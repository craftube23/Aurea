<script setup lang="ts">
import { computed, type Component } from 'vue';
import {
  CalendarDays,
  Clock,
  Compass,
  FolderHeart,
  HardDrive,
  Images,
  Mail,
  MapPin,
  Play,
  Settings,
  Sparkles,
  WandSparkles,
} from '@lucide/vue';
import type { NavIconKey } from '@/stores/navigation';

const props = withDefaults(
  defineProps<{
    name: NavIconKey;
    size?: number;
  }>(),
  {
    size: 18,
  },
);

const iconMap: Record<NavIconKey, Component> = {
  sparkles: Sparkles,
  images: Images,
  clock: Clock,
  'folder-heart': FolderHeart,
  'map-pin': MapPin,
  wand: WandSparkles,
  mail: Mail,
  calendar: CalendarDays,
  compass: Compass,
  'hard-drive': HardDrive,
  settings: Settings,
  play: Play,
};

const resolvedIcon = computed<Component>(() => iconMap[props.name]);
</script>

<template>
  <component :is="resolvedIcon" :size="size" aria-hidden="true" class="shrink-0" />
</template>
