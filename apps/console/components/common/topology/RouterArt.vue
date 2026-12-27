<script setup>
import { useId } from 'vue'
const uid = useId()
</script>
<template>
<svg class="art router-art" viewBox="0 0 210 126" aria-hidden="true">
  <defs>
    <linearGradient :id="uid+'-shell'" x2=".7" y2="1"><stop stop-color="#d5e4f5"/><stop offset=".5" stop-color="#fff"/><stop offset="1" stop-color="#eef4ff"/></linearGradient>
    <linearGradient :id="uid+'-edge'"><stop stop-color="#c4d2eb"/><stop offset=".12" stop-color="#f5f9ff"/><stop offset=".9" stop-color="#e3edf9"/><stop offset="1" stop-color="#c6d4ed"/></linearGradient>
    <linearGradient :id="uid+'-aerial'"><stop stop-color="#9fb7d5"/><stop offset=".26" stop-color="#fff"/><stop offset=".7" stop-color="#f6faff"/><stop offset="1" stop-color="#aabbda"/></linearGradient>
    <linearGradient :id="uid+'-side'" x2="1" y2=".7"><stop stop-color="#bdcbe4"/><stop offset="1" stop-color="#8da8ce"/></linearGradient>
    <radialGradient :id="uid+'-routerShadow'"><stop stop-color="#174488" stop-opacity=".38"/><stop offset="1" stop-color="#537dd9" stop-opacity="0"/></radialGradient>
    <g :id="uid+'-antenna'"><rect x="-4" y="-64" width="8" height="67" rx="3.5" :fill="'url(#'+uid+'-aerial)'" stroke="#adc3e2" stroke-width=".55"/><rect x="-4.4" y="-5" width="8.8" height="9" rx="2" :fill="'url(#'+uid+'-side)'"/></g>
  </defs>
  <ellipse cx="106" cy="100" rx="98" ry="24" :fill="'url(#'+uid+'-routerShadow)'"/>
  <g transform="translate(9 -3)">
    <use :href="'#'+uid+'-antenna'" transform="translate(45 74) rotate(-9) scale(1 .94)"/>
    <use :href="'#'+uid+'-antenna'" transform="translate(85 70) rotate(-3)"/>
    <use :href="'#'+uid+'-antenna'" transform="translate(124 73) rotate(4)"/>
    <use :href="'#'+uid+'-antenna'" transform="translate(163 77) rotate(11)"/>
    <path :fill="'url(#'+uid+'-edge)'" stroke="#b9cdea" stroke-width=".7" d="M8 86L149 96V107Q149 113 143 113L17 103Q9 102 8 94Z"/>
    <path :fill="'url(#'+uid+'-side)'" d="M148 95L185 75L184 86Q184 91 179 94L150 112L144 113Z"/>
    <path :fill="'url(#'+uid+'-shell)'" stroke="#bfd2ec" stroke-width=".85" d="M11 83L48 65Q51 64 58 64L179 73Q190 74 182 80L153 98Q149 100 141 99L15 90Q3 89 11 83Z"/>
    <path d="M13 90L145 100L152 99" stroke="#fff" stroke-width="1.35" fill="none"/>
    <path d="M13 96L145 106" stroke="#cbd9ed" opacity=".6"/>
    <g fill="#4a77ed"><circle cx="72" cy="99.8" r="1.65"/><circle cx="80" cy="100.5" r="1.65" fill="#11bc90"/></g>
    <g stroke="#778fb4" opacity=".66"><path v-for="n in 13" :key="n" :d="'M' + (153+n*2) + ' ' + (101-n*1.23) + 'v4'"/></g>
    <path d="M86 80L96 78L104 81L95 83Z" fill="#b0bfd5" opacity=".75"/>
  </g>
</svg>
</template>
