<script setup>
import { useId } from 'vue'
const uid = useId()
</script>
<template>
<svg class="art" viewBox="0 0 210 126" aria-hidden="true">
  <defs>
    <linearGradient :id="uid+'-metal'" x2=".12" y2="1">
      <stop stop-color="var(--white)"/><stop offset=".7" stop-color="var(--body-edge,var(--grid))"/>
      <stop offset="1" stop-color="var(--white)"/>
    </linearGradient>
    <linearGradient :id="uid+'-screen'" x1=".34" y1="0" x2=".72" y2="1">
      <stop stop-color="var(--globe,var(--secondary))"/><stop offset=".67" stop-color="var(--body-low,var(--accent))"/>
      <stop offset="1" stop-color="var(--beam,var(--glow))"/>
    </linearGradient>
  </defs>
  <ellipse cx="104" cy="110" rx="61" ry="6" fill="var(--backdrop)" opacity=".65"/>
  <path d="M94 83H116L119 104L138 108V111H72V108L91 104Z" :fill="'url(#'+uid+'-metal)'"/>
  <rect x="36" y="14" width="138" height="79" rx="5" :fill="'url(#'+uid+'-metal)'"/>
  <rect x="37" y="15" width="136" height="75" rx="4" fill="var(--globe,var(--ink))"/>
  <rect x="40" y="18" width="130" height="69" rx="2" :fill="'url(#'+uid+'-screen)'"/>
  <g stroke="var(--beam-light,var(--white))" stroke-width=".6" fill="none">
    <path v-for="line in 12" :key="line" :d="'M40 '+(84-line*2)+' C82 45 112 '+(90-line*3)+' 170 '+(23+line*4)" :opacity="line/15"/>
  </g>
</svg>
</template>
