<script setup>
import { useId } from 'vue'
const uid = useId()
</script>
<template>
<svg class="art" viewBox="0 0 210 126" aria-hidden="true">
  <defs>
    <radialGradient :id="uid+'-ocean'" cx=".43" cy=".6" r=".61">
      <stop stop-color="var(--globe,#215bb3)"/><stop offset=".78" stop-color="var(--body-low,#397ce2)"/>
      <stop offset=".94" stop-color="var(--beam,#69c0ff)"/><stop offset="1" stop-color="var(--globe-rim,#d4eeff)"/>
    </radialGradient>
    <clipPath :id="uid+'-orb'"><circle cx="105" cy="62" r="44"/></clipPath>
    <pattern :id="uid+'-land'" width="2.55" height="2.55" patternUnits="userSpaceOnUse"><circle r=".92" cx="1.2" cy="1.2" fill="var(--globe-rim,#fff)"/></pattern>
    <radialGradient :id="uid+'-orbShadow'"><stop stop-color="#417bfc" stop-opacity=".43"/><stop offset="1" stop-color="#719cff" stop-opacity="0"/></radialGradient>
    <linearGradient :id="uid+'-orbit'" x1=".2" y1=".1" x2=".75" y2=".85"><stop stop-color="#d4efff"/><stop offset="1" stop-color="#70a7fa"/></linearGradient>
  </defs>
  <ellipse cx="105" cy="108" rx="62" ry="13" :fill="'url(#'+uid+'-orbShadow)'"/>
  <circle cx="105" cy="62" r="44" :fill="'url(#'+uid+'-ocean)'" stroke="var(--globe-rim,#83c2ff)" stroke-width=".65"/>
  <g :clip-path="'url(#'+uid+'-orb)'">
    <g transform="rotate(-13 105 62)" fill="none" stroke="#d9eeff" opacity=".39" stroke-width=".46">
      <ellipse v-for="radius in [12,24,34,41]" :key="radius" cx="105" cy="62" :rx="radius" ry="44"/>
      <path d="M105 18v88M70 33Q105 48 140 33M62 48Q105 64 148 48M61 63Q105 78 149 63M61 77Q105 92 149 77M70 91Q105 103 140 91"/>
    </g>
    <path :fill="'url(#'+uid+'-land)'" d="M60 47L70 36L77 39L83 33L91 37L96 29L103 29L102 24L110 24L116 29L124 25L146 36L145 47L138 41L129 46L130 51L123 50L119 56L121 61L115 63L115 56L111 58L113 65L105 72L101 68L100 73L106 81L99 80L96 73L91 64L83 76L78 65L70 62L65 56L61 55Z M63 59L71 66L63 71Z M125 54L127 64L120 69L126 61Z M111 72L116 74L116 81L111 80Z M92 78L98 84L113 88L109 90L98 87Z M124 86L129 89L134 87L145 100L110 106L111 96L120 91Z"/>
  </g>
  <g transform="rotate(-24 105 62)">
    <path d="M62 51C24 59 25 80 105 80S186 59 148 51" :stroke="'url(#'+uid+'-orbit)'" stroke-width=".95" fill="none"/>
    <circle cx="162" cy="73" r="2.6" fill="var(--accent)" stroke="#e7f3ff" stroke-width=".8"/>
  </g>
</svg>
</template>
