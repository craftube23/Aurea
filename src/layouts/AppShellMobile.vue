<script setup lang="ts">
import { RouterLink, useRoute, useRouter } from 'vue-router';
import {
  Heart,
  Images,
  Lock,
  LogIn,
  LogOut,
  Play,
  Plus,
  Sparkles,
  UserRound,
  WandSparkles,
  X,
} from '@lucide/vue';
import { useAuthStore } from '@/stores/auth';
import { useNavigationStore } from '@/stores/navigation';
import NavSectionIcon from './NavSectionIcon.vue';

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const navigationStore = useNavigationStore();

async function handleMobileSignOut(): Promise<void> {
  navigationStore.closeMobileNosotros();
  await authStore.signOut('global');
  await router.push('/login');
}

function isActive(targetPath: string): boolean {
  return route.path === targetPath || route.path.startsWith(`${targetPath}/`);
}
</script>

<template>
  <div
    class="flex min-h-screen flex-col bg-[#0E0D0C] font-['Plus_Jakarta_Sans'] text-[#F5F0E8]"
    data-testid="app-shell-mobile"
  >
    <!-- Cabecera Editorial Compacta -->
    <header
      class="sticky top-0 z-30 flex items-center justify-between border-b border-[#2E2924] bg-[#171513]/95 px-4 py-3 backdrop-blur-md"
    >
      <RouterLink to="/inicio" class="flex flex-col">
        <span
          class="font-['Cormorant_Garamond'] text-xl font-semibold tracking-[0.2em] text-[#F5F0E8]"
        >
          ÁUREA
        </span>
        <span
          class="flex items-center gap-1 font-['JetBrains_Mono'] text-[9px] tracking-[0.14em] text-[#D4A373]"
        >
          <Lock :size="9" aria-hidden="true" />
          <span>ARCHIVO PRIVADO · $0 MODE</span>
        </span>
      </RouterLink>

      <div class="flex items-center gap-2">
        <RouterLink
          to="/perfil"
          data-testid="mobile-profile-link"
          class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 font-['JetBrains_Mono'] text-[11px]"
          :class="
            isActive('/perfil')
              ? 'border-[#D4A373] bg-[#211E1B] text-[#F5F0E8]'
              : 'border-[#2E2924] bg-[#211E1B] text-[#A69D91] hover:border-[#D4A373]/40 hover:text-[#F5F0E8]'
          "
          aria-label="Abrir Perfil y Espacio de Pareja"
        >
          <UserRound :size="12" class="text-[#D4A373]" aria-hidden="true" />
          <span>{{
            authStore.isAuthenticated ? (authStore.memberSlot ?? 'Perfil') : 'Perfil'
          }}</span>
        </RouterLink>

        <RouterLink
          to="/recuerdos"
          class="inline-flex items-center gap-1.5 rounded-full border border-[#2E2924] bg-[#211E1B] px-3 py-1.5 font-['JetBrains_Mono'] text-[11px] text-[#D4A373] hover:border-[#D4A373]/40"
          aria-label="Abrir Sala de Proyección"
        >
          <Play :size="12" aria-hidden="true" />
          <span>Cine</span>
        </RouterLink>
      </div>
    </header>

    <!-- Área Principal con espacio para BottomNav + safe-area -->
    <main class="w-full flex-1 px-4 pt-5 pb-28">
      <slot />
    </main>

    <!-- Sub-acceso "Nosotros" (Sheet inferior móvil) -->
    <div
      v-if="navigationStore.isMobileNosotrosOpen"
      class="fixed inset-0 z-40 flex flex-col justify-end bg-black/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Menú Nosotros y Archivo"
      data-testid="mobile-nosotros-sheet"
      @click.self="navigationStore.closeMobileNosotros()"
    >
      <div
        class="max-h-[78vh] overflow-y-auto rounded-t-[20px] border-t border-[#2E2924] bg-[#171513] px-4 pt-4 pb-24 shadow-[0_-12px_32px_rgba(0,0,0,0.6)]"
      >
        <div class="mb-4 flex items-center justify-between border-b border-[#2E2924] pb-3">
          <div>
            <p class="font-['Cormorant_Garamond'] text-xl font-semibold text-[#F5F0E8]">
              Nosotros · Rincón Íntimo
            </p>
            <p class="font-['JetBrains_Mono'] text-[10px] tracking-wider text-[#A69D91] uppercase">
              Cartas · Calendario · Sueños · Mapa · Cuota $0
            </p>
          </div>
          <button
            type="button"
            class="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#2E2924] bg-[#211E1B] text-[#A69D91] hover:text-[#F5F0E8]"
            aria-label="Cerrar menú Nosotros"
            @click="navigationStore.closeMobileNosotros()"
          >
            <X :size="16" />
          </button>
        </div>

        <div class="grid grid-cols-2 gap-2.5">
          <RouterLink
            v-for="item in navigationStore.mobileNosotrosSections"
            :key="item.id"
            :to="item.to"
            :data-testid="`mobile-nosotros-link-${item.id}`"
            class="flex items-center gap-2.5 rounded-[14px] border px-3 py-3 text-xs font-medium"
            :class="
              isActive(item.to)
                ? 'border-[#D4A373] bg-[#211E1B] text-[#F5F0E8]'
                : 'border-[#2E2924] bg-[#211E1B]/70 text-[#A69D91] hover:text-[#F5F0E8]'
            "
            @click="navigationStore.closeMobileNosotros()"
          >
            <span class="text-[#D4A373]">
              <NavSectionIcon :name="item.icon" :size="16" />
            </span>
            <span class="truncate">{{ item.label }}</span>
          </RouterLink>

          <RouterLink
            to="/perfil"
            data-testid="mobile-nosotros-link-profile"
            class="flex items-center gap-2.5 rounded-[14px] border px-3 py-3 text-xs font-medium"
            :class="
              isActive('/perfil')
                ? 'border-[#D4A373] bg-[#211E1B] text-[#F5F0E8]'
                : 'border-[#2E2924] bg-[#211E1B]/70 text-[#A69D91] hover:text-[#F5F0E8]'
            "
            @click="navigationStore.closeMobileNosotros()"
          >
            <span class="text-[#D4A373]">
              <UserRound :size="16" aria-hidden="true" />
            </span>
            <span class="truncate">Perfil &amp; 2FA</span>
          </RouterLink>

          <button
            v-if="authStore.isAuthenticated"
            type="button"
            data-testid="mobile-signout-button"
            class="flex items-center gap-2.5 rounded-[14px] border border-[#D96B6B]/40 bg-[#D96B6B]/10 px-3 py-3 text-xs font-medium text-[#D96B6B]"
            @click="handleMobileSignOut"
          >
            <LogOut :size="16" aria-hidden="true" />
            <span class="truncate">Cerrar sesión</span>
          </button>
          <RouterLink
            v-else
            to="/login"
            data-testid="mobile-login-link"
            class="flex items-center gap-2.5 rounded-[14px] border border-[#2E2924] bg-[#211E1B]/70 px-3 py-3 text-xs font-medium text-[#D4A373]"
            @click="navigationStore.closeMobileNosotros()"
          >
            <LogIn :size="16" aria-hidden="true" />
            <span class="truncate">Iniciar sesión</span>
          </RouterLink>
        </div>
      </div>
    </div>

    <!-- BottomNav Fija Inferior de 5 Accesos -->
    <nav
      class="fixed inset-x-0 bottom-0 z-50 border-t border-[#2E2924] bg-[#171513]/95 px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-md"
      aria-label="Navegación móvil inferior"
      data-testid="mobile-bottom-nav"
    >
      <div class="mx-auto grid max-w-md grid-cols-5 items-center gap-1">
        <!-- 1. Inicio -->
        <RouterLink
          to="/inicio"
          data-testid="mobile-tab-inicio"
          :aria-current="isActive('/inicio') ? 'page' : undefined"
          class="flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-medium"
          :class="isActive('/inicio') ? 'text-[#D4A373]' : 'text-[#A69D91]'"
        >
          <Sparkles :size="18" aria-hidden="true" />
          <span>Inicio</span>
        </RouterLink>

        <!-- 2. Galería -->
        <RouterLink
          to="/galeria"
          data-testid="mobile-tab-galeria"
          :aria-current="isActive('/galeria') ? 'page' : undefined"
          class="flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-medium"
          :class="isActive('/galeria') ? 'text-[#D4A373]' : 'text-[#A69D91]'"
        >
          <Images :size="18" aria-hidden="true" />
          <span>Galería</span>
        </RouterLink>

        <!-- 3. + Subir (Central Ámbar) -->
        <RouterLink
          to="/subir"
          data-testid="mobile-tab-subir"
          :aria-current="isActive('/subir') ? 'page' : undefined"
          class="mx-auto flex h-11 items-center justify-center gap-1 rounded-full bg-[#D4A373] px-3.5 text-xs font-semibold text-[#0E0D0C] shadow-[0_6px_18px_rgba(212,163,115,0.3)]"
          aria-label="Subir recuerdo"
        >
          <Plus :size="17" aria-hidden="true" />
          <span>Subir</span>
        </RouterLink>

        <!-- 4. Estudio -->
        <RouterLink
          to="/estudio"
          data-testid="mobile-tab-estudio"
          :aria-current="isActive('/estudio') ? 'page' : undefined"
          class="flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-medium"
          :class="isActive('/estudio') ? 'text-[#D4A373]' : 'text-[#A69D91]'"
        >
          <WandSparkles :size="18" aria-hidden="true" />
          <span>Estudio</span>
        </RouterLink>

        <!-- 5. Nosotros (Sub-acceso) -->
        <button
          type="button"
          data-testid="mobile-tab-nosotros"
          :aria-expanded="navigationStore.isMobileNosotrosOpen"
          class="flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-medium"
          :class="
            navigationStore.isMobileNosotrosOpen || navigationStore.isNosotrosRouteActive
              ? 'text-[#D4A373]'
              : 'text-[#A69D91]'
          "
          @click="navigationStore.toggleMobileNosotros()"
        >
          <Heart :size="18" aria-hidden="true" />
          <span>Nosotros</span>
        </button>
      </div>
    </nav>
  </div>
</template>
