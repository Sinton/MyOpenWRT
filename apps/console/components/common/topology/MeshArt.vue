<script setup>
import { useId } from 'vue'
const uid = useId()
</script>
<template>
<svg class="art mesh-art" viewBox="0 0 210 126" aria-hidden="true">
  <defs>
    <radialGradient :id="uid+'-floorShadow'">
      <stop stop-color="#0b1322" stop-opacity=".46"/>
      <stop offset=".62" stop-color="#192842" stop-opacity=".18"/>
      <stop offset="1" stop-color="#192842" stop-opacity="0"/>
    </radialGradient>
    <linearGradient :id="uid+'-capGrad'" x1="0" y1="0" x2="1" y2=".4">
      <stop stop-color="#485160"/>
      <stop offset=".52" stop-color="#373e4b"/>
      <stop offset="1" stop-color="#2a303b"/>
    </linearGradient>
    <linearGradient :id="uid+'-glossLeft'" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#272d37"/>
      <stop offset=".08" stop-color="#1a1e26"/>
      <stop offset=".56" stop-color="#20252f"/>
      <stop offset=".70" stop-color="#495364"/>
      <stop offset=".80" stop-color="#e4edf8"/>
      <stop offset=".86" stop-color="#9aa9be"/>
      <stop offset=".94" stop-color="#2c3340"/>
      <stop offset="1" stop-color="#161a21"/>
    </linearGradient>
    <linearGradient :id="uid+'-matteLeft'" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#3a414f"/>
      <stop offset=".10" stop-color="#2f3542"/>
      <stop offset=".58" stop-color="#353c4a"/>
      <stop offset=".76" stop-color="#6b7689"/>
      <stop offset=".85" stop-color="#586274"/>
      <stop offset=".95" stop-color="#323845"/>
      <stop offset="1" stop-color="#222731"/>
    </linearGradient>
    <linearGradient :id="uid+'-glossRight'" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#171b22"/>
      <stop offset=".07" stop-color="#303746"/>
      <stop offset=".15" stop-color="#dde7f4"/>
      <stop offset=".22" stop-color="#8f9fb6"/>
      <stop offset=".33" stop-color="#252b36"/>
      <stop offset=".90" stop-color="#191d25"/>
      <stop offset="1" stop-color="#29303b"/>
    </linearGradient>
    <linearGradient :id="uid+'-matteRight'" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#232832"/>
      <stop offset=".07" stop-color="#39404e"/>
      <stop offset=".17" stop-color="#687386"/>
      <stop offset=".28" stop-color="#485060"/>
      <stop offset=".42" stop-color="#343b49"/>
      <stop offset=".92" stop-color="#2c323e"/>
      <stop offset="1" stop-color="#3a414f"/>
    </linearGradient>
    <radialGradient :id="uid+'-ledHalo'">
      <stop stop-color="#8fd4ff" stop-opacity=".85"/>
      <stop offset=".5" stop-color="#3d9bff" stop-opacity=".35"/>
      <stop offset="1" stop-color="#3d9bff" stop-opacity="0"/>
    </radialGradient>
    <clipPath :id="uid+'-rearClip'">
      <path d="M113 19C113 14.8 124 13 136 13.4L161 15.2C166.5 15.7 169 17.5 169 20.5V93.5C169 96.4 165.5 98 159.5 98.5L133.5 100.4C121 101.2 113 98.6 113 94.4Z"/>
    </clipPath>
    <clipPath :id="uid+'-frontClip'">
      <path d="M41 26.5C41 23.3 44 21.3 50 20.8L78 18.8C91.5 18 103 20.2 103 24.8V106.8C103 111.5 92.5 114.4 79.5 113.6L50 111.2C43.8 110.6 41 108.6 41 105.4Z"/>
    </clipPath>
  </defs>

  <ellipse cx="141" cy="100" rx="39" ry="7.5" :fill="'url(#'+uid+'-floorShadow)'"/>
  <ellipse cx="73" cy="113" rx="45" ry="9" :fill="'url(#'+uid+'-floorShadow)'"/>

  <!-- Companion Mesh Sub-Router (BE3600 Pro Unit 2, rear-right) -->
  <g>
    <path d="M115 95.5C115 99 122.5 101.4 133.5 100.7L158.5 98.8C164 98.3 167 96.9 167 94.5V96.6C167 99 164 100.5 158.5 101L133.5 102.8C122.5 103.5 115 101.2 115 97.6Z" fill="#13171e"/>
    <g :clip-path="'url(#'+uid+'-rearClip)'">
      <rect x="111" y="12" width="60" height="39.5" :fill="'url(#'+uid+'-glossRight)'"/>
      <path d="M111 49.5Q123 52.8 171 48.8V103H111Z" :fill="'url(#'+uid+'-matteRight)'"/>
      <path d="M112 49.5Q123 52.8 170 48.8" stroke="#141820" stroke-width="1.05" fill="none"/>
      <path d="M112 50.4Q123 53.7 170 49.7" stroke="#6d788c" stroke-opacity=".35" stroke-width=".65" fill="none"/>
    </g>
    <path d="M113 19C113 14.8 124 13 136 13.4L161 15.2C166.5 15.7 169 17.5 169 20.5V93.5C169 96.4 165.5 98 159.5 98.5L133.5 100.4C121 101.2 113 98.6 113 94.4Z"
      fill="none" stroke="#69758a" stroke-opacity=".46" stroke-width=".75"/>
    <path d="M114.6 18.4C114.6 15.4 123.5 13.8 135.5 14.2L159.8 15.9C165.2 16.3 167.4 17.6 167.4 19.6C167.4 21.7 159.6 22.8 147.8 22.4L123.4 20.9C117.2 20.5 114.6 19.6 114.6 18.4Z"
      fill="#181c23" stroke="#5f6b7e" stroke-opacity=".5" stroke-width=".6"/>
    <path d="M116.5 18.2C116.5 15.8 124.4 14.5 135.5 14.9L158.4 16.4C163.3 16.8 165.4 17.8 165.4 19.3C165.4 20.9 158.4 21.9 147.5 21.5L124.5 20.2C119 19.8 116.5 19.1 116.5 18.2Z"
      :fill="'url(#'+uid+'-capGrad)'" stroke="#8592a8" stroke-opacity=".38" stroke-width=".5"/>
    <line x1="136" y1="18.1" x2="146" y2="18.7" stroke="#9aa6ba" stroke-opacity=".55" stroke-width=".85" stroke-linecap="round"/>
    <circle cx="126.5" cy="17.7" r="1.15" fill="none" stroke="#8d9ab0" stroke-opacity=".5" stroke-width=".55"/>
    <ellipse cx="121.6" cy="91.2" rx="3.4" ry="5.4" :fill="'url(#'+uid+'-ledHalo)'"/>
    <rect x="120.7" y="88.8" width="1.75" height="4.7" rx=".88" fill="#dcf2ff"/>
  </g>

  <!-- Primary Mesh Router (BE3600 Pro Unit 1, front-left) -->
  <g>
    <path d="M43 106.8C43 109.5 46 111.2 51.5 111.7L79.5 114C91.2 114.8 101 112.1 101 108V110.2C101 114.4 91.2 117 79.5 116.2L51.5 113.8C46 113.3 43 111.6 43 109Z" fill="#12161d"/>
    <g :clip-path="'url(#'+uid+'-frontClip)'">
      <rect x="39" y="17" width="66" height="44.5" :fill="'url(#'+uid+'-glossLeft)'"/>
      <path d="M39 58.6L80 61.5Q94.5 62.4 105 59.4V116H39Z" :fill="'url(#'+uid+'-matteLeft)'"/>
      <path d="M40 58.6L80 61.5Q94.5 62.4 104 59.4" stroke="#13171f" stroke-width="1.1" fill="none"/>
      <path d="M40 59.6L80 62.5Q94.5 63.4 104 60.4" stroke="#737f94" stroke-opacity=".38" stroke-width=".7" fill="none"/>
    </g>
    <path d="M41 26.5C41 23.3 44 21.3 50 20.8L78 18.8C91.5 18 103 20.2 103 24.8V106.8C103 111.5 92.5 114.4 79.5 113.6L50 111.2C43.8 110.6 41 108.6 41 105.4Z"
      fill="none" stroke="#727f96" stroke-opacity=".52" stroke-width=".8"/>
    <path d="M42.8 25.4C42.8 23.2 45.4 21.8 51 21.3L77.8 19.5C90.2 18.7 101.2 20.5 101.2 23.9C101.2 27.1 92.4 28.9 80.2 28.2L53.2 26.5C46.2 26 42.8 26.5 42.8 25.4Z"
      fill="#171b22" stroke="#647084" stroke-opacity=".55" stroke-width=".65"/>
    <path d="M44.8 25C44.8 23.3 47.4 22.2 52.4 21.8L77.6 20.1C88.8 19.4 99 21 99 23.8C99 26.4 91.2 27.9 80 27.3L54.6 25.8C48.4 25.4 44.8 26 44.8 25Z"
      :fill="'url(#'+uid+'-capGrad)'" stroke="#8d9bb2" stroke-opacity=".42" stroke-width=".55"/>
    <line x1="65.5" y1="23.9" x2="77" y2="23.3" stroke="#a2afc4" stroke-opacity=".6" stroke-width=".95" stroke-linecap="round"/>
    <circle cx="87.5" cy="23.4" r="1.3" fill="none" stroke="#96a4ba" stroke-opacity=".55" stroke-width=".6"/>
    <ellipse cx="93.6" cy="103.5" rx="3.8" ry="6" :fill="'url(#'+uid+'-ledHalo)'"/>
    <rect x="92.6" y="100.8" width="1.95" height="5.3" rx=".98" fill="#e2f5ff"/>
  </g>
</svg>
</template>
