<script setup>
import '@/components/proxy/subscriptions.css'
import ProxyService from '@/components/common/ProxyService.vue'
import ProfileList from '@/components/proxy/ProfileList.vue'
import ProfileDetails from '@/components/proxy/ProfileDetails.vue'
</script>
<template>
<div class="profiles">
  <div class="stack"><ProxyService/><ProfileList/></div>
  <ProfileDetails/>
</div>
</template>
