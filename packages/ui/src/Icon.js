import {
  ExternalLink, SlidersHorizontal, LogOut,
  LayoutDashboard, Globe, ShieldCheck, ChartNoAxesCombined, Activity, Settings,
  Bell, Moon, Sun, ChevronRight, ChevronDown, ArrowDown, ArrowUp, Menu, X, Check, Clock3,
  Cpu, MemoryStick, HardDrive, RefreshCw, CircleCheck, CircleAlert, Gauge, Power, EthernetPort,
  Router, History, FileText, Plus, Pencil, Trash2, Search, Layers, FileUp, Link2, ArrowRight, ListFilter, Shield, Timer,
  Copy, ScrollText, Inbox, CheckCheck, ArrowDownUp, CircleX, TriangleAlert, Info
} from '@lucide/vue'
import { h } from 'vue'
const library = {
  ExternalLink, SlidersHorizontal, LogOut,
  LayoutDashboard, Globe, ShieldCheck, ChartNoAxesCombined, Activity, Settings,
  Bell, Moon, Sun, ChevronRight, ChevronDown, ArrowDown, ArrowUp, Menu, X, Check, Clock3,
  Cpu, MemoryStick, HardDrive, RefreshCw, CircleCheck, CircleAlert, Gauge, Power, EthernetPort,
  Router, History, FileText, Plus, Pencil, Trash2, Search, Layers, FileUp, Link2, ArrowRight, ListFilter, Shield, Timer,
  Copy, ScrollText, Inbox, CheckCheck, ArrowDownUp, CircleX, TriangleAlert, Info
}
export const Icon = (props) => h(library[props.name], {
  size: props.size ?? 18, strokeWidth: 1.85, 'aria-hidden': true
})
Icon.props = ['name', 'size']
