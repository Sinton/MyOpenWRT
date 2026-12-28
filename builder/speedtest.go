// Compiled into the loopback-only, authenticated sing-box Clash controller.
package clashapi

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"os"
	"strconv"
	"sync"
	"sync/atomic"
	"time"

	"github.com/sagernet/sing-box/adapter"
	C "github.com/sagernet/sing-box/constant"
	M "github.com/sagernet/sing/common/metadata"
)

const (
	speedOrigin    = "https://speed.cloudflare.com"
	downloadWindow = 6 * time.Second
	uploadWindow   = 4500 * time.Millisecond
	jobLifetime    = 26 * time.Second
	decimalMB      = 1000000
)

type speedCommand struct {
	Action string
	ID     string
	Tag    string
	Limit  int64
	Upload bool
}

type speedSnapshot struct {
	ID        string  `json:"id"`
	Phase     string  `json:"phase"`
	Status    string  `json:"status"`
	Latencies []int64 `json:"latencies"`
	Down      int64   `json:"down"`
	Up        int64   `json:"up"`
	DownMS    int64   `json:"downMs"`
	UpMS      int64   `json:"upMs"`
}

type speedTask struct {
	sync.Mutex
	snapshot speedSnapshot
	cancel   context.CancelFunc
}

func speedHandler(server *Server) http.HandlerFunc {
	job := new(speedTask)
	// Only a dedicated, temporary no-inbound probe process receives this variable.
	if os.Getenv("MYOPENWRT_SPEED_PROBE") == "1" {
		time.AfterFunc(jobLifetime+12*time.Second, func() { os.Exit(0) })
	}
	return func(w http.ResponseWriter, r *http.Request) {
		var cmd speedCommand
		if json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&cmd) != nil {
			w.WriteHeader(400)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		if id, err := hex.DecodeString(cmd.ID); err != nil || len(id) != 16 {
			w.WriteHeader(400)
			return
		}
		job.Lock()
		defer job.Unlock()
		switch cmd.Action {
		case "start":
			if job.snapshot.Status == "running" || job.snapshot.ID == cmd.ID {
				w.WriteHeader(409)
				return
			}
			if !validBudget(cmd.Limit) {
				w.WriteHeader(400)
				return
			}
			outbound, ok := server.outbound.Outbound(cmd.Tag)
			if !ok || outbound.Type() == C.TypeDirect || outbound.Type() == C.TypeBlock {
				w.WriteHeader(400)
				return
			}
			if _, group := outbound.(adapter.OutboundGroup); group {
				w.WriteHeader(400)
				return
			}
			transport := &http.Transport{DisableCompression: true, DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
				return outbound.DialContext(ctx, network, M.ParseSocksaddr(addr))
			}}
			client := &http.Client{Transport: transport, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
			ctx, cancel := context.WithTimeout(context.Background(), jobLifetime)
			job.cancel = cancel
			job.snapshot = speedSnapshot{ID: cmd.ID, Phase: "latency", Status: "running"}
			go func() {
				defer transport.CloseIdleConnections()
				defer cancel()
				job.run(ctx, client, cmd)
			}()
		case "poll", "cancel":
			if cmd.ID != job.snapshot.ID {
				w.WriteHeader(404)
				return
			}
			if cmd.Action == "cancel" && job.cancel != nil {
				job.cancel()
			}
		default:
			w.WriteHeader(400)
			return
		}
		json.NewEncoder(w).Encode(job.snapshot)
	}
}

func validBudget(mb int64) bool { return mb == 50 || mb == 100 || mb == 250 || mb == 500 }

type zeroPayload struct{ read atomic.Int64 }

func (z *zeroPayload) Read(buf []byte) (int, error) {
	clear(buf)
	z.read.Add(int64(len(buf)))
	return len(buf), nil
}

func (job *speedTask) run(ctx context.Context, c *http.Client, cmd speedCommand) {
	status := "failed"
	defer func() {
		job.Lock()
		defer job.Unlock()
		if errors.Is(ctx.Err(), context.Canceled) {
			status = "cancelled"
		}
		job.snapshot.Status = status
		job.cancel = nil
	}()
	for i := 0; i < 5; i++ {
		probe, stop := context.WithTimeout(ctx, 3*time.Second)
		req, _ := http.NewRequestWithContext(probe, http.MethodGet, speedOrigin+"/__down?bytes=0", nil)
		start := time.Now()
		res, err := c.Do(req)
		if err != nil {
			stop()
			return
		}
		n, err := io.Copy(io.Discard, io.LimitReader(res.Body, 1))
		res.Body.Close()
		stop()
		if err != nil || n != 0 || res.StatusCode != http.StatusOK {
			return
		}
		job.Lock()
		job.snapshot.Latencies = append(job.snapshot.Latencies, max(1, time.Since(start).Milliseconds()))
		job.Unlock()
	}
	budget := cmd.Limit * decimalMB
	down := budget
	if cmd.Upload {
		down = budget * 4 / 5
	}
	if !job.transfer(ctx, c, false, down, downloadWindow) {
		return
	}
	if cmd.Upload && !job.transfer(ctx, c, true, budget-job.snapshot.Down, uploadWindow) {
		return
	}
	status = "done"
}

// Count download payload as read. Upload bytes are counted as consumed by the
// transport, but a successful response is required before reporting a speed.
func (job *speedTask) transfer(parent context.Context, c *http.Client, upload bool, budget int64, window time.Duration) bool {
	ctx, stop := context.WithTimeout(parent, window)
	defer stop()
	start := time.Now()
	var total int64
	var confirmed bool
	job.Lock()
	job.snapshot.Phase = "download"
	if upload {
		job.snapshot.Phase = "upload"
	}
	job.Unlock()
	record := func(n int64) {
		total += n
		elapsed := max(1, time.Since(start).Milliseconds())
		job.Lock()
		defer job.Unlock()
		if upload {
			job.snapshot.Up = total
			job.snapshot.UpMS = elapsed
		} else {
			job.snapshot.Down = total
			job.snapshot.DownMS = elapsed
		}
	}
	defer record(0)
	for total < budget && ctx.Err() == nil {
		var payload zeroPayload
		size := min(budget-total, 25*decimalMB)
		req, _ := http.NewRequestWithContext(ctx, http.MethodGet, speedOrigin+"/__down?bytes="+strconv.FormatInt(size, 10), nil)
		if upload {
			size = min(size, decimalMB)
			req, _ = http.NewRequestWithContext(ctx, http.MethodPost, speedOrigin+"/__up", io.LimitReader(&payload, size))
			req.ContentLength = size
			req.Header.Set("Content-Type", "application/octet-stream")
		}
		res, err := c.Do(req)
		if upload {
			record(payload.read.Load())
		}
		if err != nil {
			if ctx.Err() != nil {
				break
			}
			return false
		}
		if upload && payload.read.Load() != size {
			res.Body.Close()
			return false
		}
		if res.StatusCode < 200 || res.StatusCode >= 300 {
			res.Body.Close()
			return false
		}
		if upload {
			_, err = io.Copy(io.Discard, io.LimitReader(res.Body, 4096))
			confirmed = confirmed || err == nil
		} else {
			before := total
			_, err = io.Copy(speedWriter(record), io.LimitReader(res.Body, size))
			if total-before != size && ctx.Err() == nil {
				res.Body.Close()
				return false
			}
		}
		res.Body.Close()
		if err != nil && ctx.Err() == nil {
			return false
		}
	}
	return parent.Err() == nil && total > 0 && (!upload || confirmed)
}

type speedWriter func(int64)

func (w speedWriter) Write(p []byte) (int, error) { w(int64(len(p))); return len(p), nil }
