<script setup lang="ts">
import { Camera, LayoutGrid, Scissors } from '@lucide/vue';
import PhaseArchitectureBadge from '@/layouts/PhaseArchitectureBadge.vue';
import { useNavigationStore, type StudioTab } from '@/stores/navigation';
import PhotoEditorWorkspace from '@/features/photo-editor/components/PhotoEditorWorkspace.vue';
import CollageEditorWorkspace from '@/features/collage-editor/components/CollageEditorWorkspace.vue';
import VideoEditorWorkspace from '@/features/video-editor/components/VideoEditorWorkspace.vue';

const navigationStore = useNavigationStore();

const tabs: readonly { id: StudioTab; label: string; code: string }[] = [
  { id: 'photo', label: 'Foto', code: 'D09' },
  { id: 'collage', label: 'Collage', code: 'D10' },
  { id: 'video', label: 'Video', code: 'D11' },
];
</script>

<template>
  <section aria-labelledby="studio-heading" data-testid="creative-studio-view" class="space-y-6">
    <header
      class="flex flex-col justify-between gap-4 border-b border-[#2E2924] pb-5 sm:flex-row sm:items-end"
    >
      <div class="space-y-2">
        <PhaseArchitectureBadge
          phase="Fase 5"
          label="Konva, MediaRecorder &amp; FFmpeg.wasm Diferido"
          tone="amber"
        />
        <h1
          id="studio-heading"
          class="font-['Cormorant_Garamond'] text-3xl font-semibold text-[#F5F0E8] sm:text-4xl"
        >
          Estudio Creativo
        </h1>
        <p class="text-sm text-[#A69D91]">
          Laboratorio editorial no destructivo fiel a las vistas D09, D10 y D11 aprobadas en Figma.
        </p>
      </div>

      <!-- Pestañas Foto / Collage / Video -->
      <div
        class="inline-flex rounded-[14px] border border-[#2E2924] bg-[#171513] p-1"
        role="tablist"
        aria-label="Herramientas del Estudio Creativo"
      >
        <button
          v-for="tab in tabs"
          :key="tab.id"
          type="button"
          role="tab"
          :data-testid="`studio-tab-${tab.id}`"
          :aria-selected="navigationStore.activeStudioTab === tab.id"
          class="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors"
          :class="
            navigationStore.activeStudioTab === tab.id
              ? 'bg-[#D4A373] text-[#0E0D0C]'
              : 'text-[#A69D91] hover:text-[#F5F0E8]'
          "
          @click="navigationStore.setStudioTab(tab.id)"
        >
          <Camera v-if="tab.id === 'photo'" :size="14" aria-hidden="true" />
          <LayoutGrid v-else-if="tab.id === 'collage'" :size="14" aria-hidden="true" />
          <Scissors v-else :size="14" aria-hidden="true" />
          <span>{{ tab.label }}</span>
          <span class="font-['JetBrains_Mono'] text-[10px] opacity-80">{{ tab.code }}</span>
        </button>
      </div>
    </header>

    <PhotoEditorWorkspace v-if="navigationStore.activeStudioTab === 'photo'" />
    <CollageEditorWorkspace v-else-if="navigationStore.activeStudioTab === 'collage'" />
    <VideoEditorWorkspace v-else />
  </section>
</template>
