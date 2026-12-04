/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import {
  AureaBadge,
  AureaButton,
  AureaCard,
  AureaChip,
  AureaInput,
  AureaModal,
  AureaStateCard,
  type AureaBadgeTone,
  type AureaButtonVariant,
} from '@/components/ui';

describe('Cine Noche Design Tokens (tokens.css)', () => {
  const tokensCss = readFileSync(resolve(process.cwd(), 'src/assets/styles/tokens.css'), 'utf-8');

  it('defines Tailwind v4 @theme, exact Figma Cine Noche CSS variables, and reduced-motion rules', () => {
    expect(tokensCss).toMatch(/@import\s+['"]tailwindcss['"];/);
    expect(tokensCss).toContain('@theme');
    expect(tokensCss).toContain('--bg-canvas: #0E0D0C;');
    expect(tokensCss).toContain('--bg-surface: #171513;');
    expect(tokensCss).toContain('--bg-elevated: #211E1B;');
    expect(tokensCss).toContain('--border-subtle: #2E2924;');
    expect(tokensCss).toContain('--border-accent: #D4A373;');
    expect(tokensCss).toContain('--text-primary: #F5F0E8;');
    expect(tokensCss).toContain('--text-secondary: #A69D91;');
    expect(tokensCss).toContain('--text-muted: #6E665C;');
    expect(tokensCss).toContain('--accent-amber: #D4A373;');
    expect(tokensCss).toContain('--accent-rose: #C97B63;');
    expect(tokensCss).toContain('--status-sage: #7A9E7E;');
    expect(tokensCss).toContain('--status-danger: #D96B6B;');
    expect(tokensCss).toContain('--shadow-cine: 0 12px 32px rgba(0, 0, 0, 0.45);');
    expect(tokensCss).toContain('@media (prefers-reduced-motion: reduce)');
  });
});

describe('AureaButton', () => {
  const variants: AureaButtonVariant[] = ['primary', 'secondary', 'ghost', 'danger'];

  it.each(variants)('renders %s variant with pressed scale and 2px amber focus ring', (variant) => {
    const wrapper = mount(AureaButton, {
      props: { variant, size: 'md' },
      slots: { default: 'Guardar recuerdo' },
    });

    const button = wrapper.get('button');
    expect(button.attributes('data-variant')).toBe(variant);
    expect(button.text()).toContain('Guardar recuerdo');
    expect(button.classes()).toContain('enabled:active:scale-[0.97]');
    expect(button.classes()).toContain('focus-visible:ring-2');
    expect(button.classes()).toContain('focus-visible:ring-[#D4A373]');
  });

  it('emits click when interactive and supports fullWidth & sizes', async () => {
    const wrapper = mount(AureaButton, {
      props: { size: 'lg', fullWidth: true, type: 'submit' },
      slots: { default: 'Continuar' },
    });

    const button = wrapper.get('button');
    expect(button.attributes('type')).toBe('submit');
    expect(button.attributes('data-size')).toBe('lg');
    expect(button.classes()).toContain('w-full');

    await button.trigger('click');
    expect(wrapper.emitted('click')).toHaveLength(1);
  });

  it('blocks clicks and marks button unavailable when disabled', async () => {
    const wrapper = mount(AureaButton, {
      props: { disabled: true },
      slots: { default: 'No disponible' },
    });

    const button = wrapper.get('button');
    expect(button.attributes('disabled')).toBeDefined();
    expect(button.attributes('aria-disabled')).toBe('true');

    await button.trigger('click');
    expect(wrapper.emitted('click')).toBeUndefined();
  });

  it('blocks clicks, renders accessible spinner, and sets aria-busy when loading', async () => {
    const wrapper = mount(AureaButton, {
      props: { loading: true },
      slots: { default: 'Sellando carta' },
    });

    const button = wrapper.get('button');
    expect(button.attributes('disabled')).toBeDefined();
    expect(button.attributes('aria-busy')).toBe('true');
    expect(button.attributes('aria-disabled')).toBe('true');
    expect(wrapper.find('[data-testid="aurea-button-spinner"]').exists()).toBe(true);
    expect(wrapper.find('.sr-only').text()).toBe('Cargando');

    await button.trigger('click');
    expect(wrapper.emitted('click')).toBeUndefined();
  });
});

describe('AureaChip', () => {
  it('toggles aria-pressed, displays count pill, and respects disabled state', async () => {
    const activeChip = mount(AureaChip, {
      props: { active: true, count: 24 },
      slots: { default: 'Videos' },
    });

    expect(activeChip.get('button').attributes('aria-pressed')).toBe('true');
    expect(activeChip.get('[data-testid="aurea-chip-count"]').text()).toBe('24');

    await activeChip.get('button').trigger('click');
    expect(activeChip.emitted('click')).toHaveLength(1);

    const disabledChip = mount(AureaChip, {
      props: { active: false, disabled: true },
      slots: { default: 'Archivados' },
    });

    expect(disabledChip.get('button').attributes('aria-pressed')).toBe('false');
    await disabledChip.get('button').trigger('click');
    expect(disabledChip.emitted('click')).toBeUndefined();
  });
});

describe('AureaInput', () => {
  it('renders amber JetBrains Mono label, binds id, and emits update:modelValue', async () => {
    const wrapper = mount(AureaInput, {
      props: {
        id: 'memory-title',
        label: 'Título del recuerdo',
        modelValue: '',
        placeholder: 'Ej. Atardecer en Lisboa',
        hint: 'Visible solo para ustedes dos',
      },
    });

    const label = wrapper.get('label');
    const input = wrapper.get('input');

    expect(label.attributes('for')).toBe('memory-title');
    expect(label.classes()).toContain('font-mono');
    expect(label.classes()).toContain('text-[#D4A373]');
    expect(input.attributes('id')).toBe('memory-title');
    expect(input.attributes('aria-invalid')).toBe('false');
    expect(input.attributes('aria-describedby')).toBe('memory-title-hint');

    await input.setValue('Nuestro viaje a Oporto');
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['Nuestro viaje a Oporto']);
  });

  it('sets aria-invalid="true" and links error + hint in aria-describedby on error', () => {
    const wrapper = mount(AureaInput, {
      props: {
        id: 'unlock-date',
        label: 'Fecha de apertura',
        modelValue: '2020-01-01',
        error: 'La fecha de apertura debe estar en el futuro',
        hint: 'Formato AAAA-MM-DD',
      },
    });

    const input = wrapper.get('input');
    const alert = wrapper.get('[role="alert"]');

    expect(input.attributes('aria-invalid')).toBe('true');
    expect(input.attributes('aria-describedby')).toBe('unlock-date-error unlock-date-hint');
    expect(alert.attributes('id')).toBe('unlock-date-error');
    expect(alert.text()).toBe('La fecha de apertura debe estar en el futuro');
  });

  it('renders success feedback with role="status" and aria-invalid="false"', () => {
    const wrapper = mount(AureaInput, {
      props: {
        id: 'drive-folder',
        label: 'Carpeta privada',
        modelValue: 'AUREA_VAULT',
        success: 'Cuota verificada sin doble conteo',
      },
    });

    const input = wrapper.get('input');
    const status = wrapper.get('[role="status"]');

    expect(input.attributes('aria-invalid')).toBe('false');
    expect(input.attributes('aria-describedby')).toBe('drive-folder-success');
    expect(status.text()).toBe('Cuota verificada sin doble conteo');
  });
});

describe('AureaCard & AureaBadge', () => {
  it('applies elevated shadow, accent border, interactive hover, and slots on AureaCard', () => {
    const wrapper = mount(AureaCard, {
      props: {
        elevated: true,
        accentBorder: true,
        interactive: true,
        padding: 'lg',
        as: 'article',
      },
      slots: {
        header: '<span>Cabecera</span>',
        default: '<p>Cuerpo editorial</p>',
        footer: '<span>Pie</span>',
      },
    });

    expect(wrapper.element.tagName).toBe('ARTICLE');
    expect(wrapper.classes()).toContain('bg-[#211E1B]');
    expect(wrapper.classes()).toContain('border-[#D4A373]/70');
    expect(wrapper.classes()).toContain('p-7');
    expect(wrapper.text()).toContain('Cabecera');
    expect(wrapper.text()).toContain('Cuerpo editorial');
    expect(wrapper.text()).toContain('Pie');
  });

  const tones: AureaBadgeTone[] = ['amber', 'sage', 'rose', 'danger', 'muted'];

  it.each(tones)('renders AureaBadge with %s tone', (tone) => {
    const wrapper = mount(AureaBadge, {
      props: { tone },
      slots: { default: '$0 MODE' },
    });

    expect(wrapper.attributes('data-tone')).toBe(tone);
    expect(wrapper.text()).toBe('$0 MODE');
  });
});

describe('AureaStateCard', () => {
  it('renders shimmer skeleton and aria-busy="true" in loading state', () => {
    const wrapper = mount(AureaStateCard, {
      props: {
        state: 'loading',
        title: 'Abriendo archivo íntimo',
        description: 'Sincronizando miniaturas cifradas…',
        actionLabel: 'Reintentar',
      },
    });

    const section = wrapper.get('section');
    expect(section.attributes('role')).toBe('status');
    expect(section.attributes('aria-busy')).toBe('true');
    expect(wrapper.find('[data-testid="aurea-state-shimmer"]').exists()).toBe(true);
    expect(wrapper.find('button').exists()).toBe(false);
  });

  it('renders paused state for Supabase project_paused and emits action', async () => {
    const wrapper = mount(AureaStateCard, {
      props: {
        state: 'paused',
        title: 'Base de datos en reposo ($0 Mode)',
        description:
          'El proyecto gratuito de Supabase entró en pausa por inactividad. Reactívalo cuando desees consultar el archivo.',
        actionLabel: 'Comprobar disponibilidad',
      },
    });

    const section = wrapper.get('section');
    expect(section.attributes('role')).toBe('status');
    expect(section.attributes('data-state')).toBe('paused');
    expect(wrapper.text()).toContain('MODO REPOSO · SUPABASE PAUSADO');

    await wrapper.get('button').trigger('click');
    expect(wrapper.emitted('action')).toHaveLength(1);
  });

  it('renders error state with role="alert" and empty state with role="status"', async () => {
    const errorCard = mount(AureaStateCard, {
      props: {
        state: 'error',
        title: 'Sesión OAuth expirada',
        description: 'Vuelve a autorizar Google Drive para continuar subiendo originales.',
        actionLabel: 'Reconectar cuenta',
      },
    });

    expect(errorCard.get('section').attributes('role')).toBe('alert');
    await errorCard.get('button').trigger('click');
    expect(errorCard.emitted('action')).toHaveLength(1);

    const emptyCard = mount(AureaStateCard, {
      props: {
        state: 'empty',
        title: 'Aún no hay cartas selladas',
        description: 'Escribe una dedicatoria para abrirla en una fecha especial.',
      },
    });

    expect(emptyCard.get('section').attributes('role')).toBe('status');
    expect(emptyCard.find('[data-testid="aurea-state-shimmer"]').exists()).toBe(false);
  });
});

describe('AureaModal', () => {
  it('renders adaptive dialog when open and closes via Esc, close button, and backdrop', async () => {
    const closedModal = mount(AureaModal, {
      props: { open: false, title: 'Oculto' },
    });
    expect(closedModal.find('[role="dialog"]').exists()).toBe(false);

    const wrapper = mount(AureaModal, {
      props: {
        open: true,
        title: 'Sellar carta hasta aniversario',
        subtitle: 'No podrá editarse una vez sellada, aunque podrás cancelarla.',
      },
      slots: {
        default: '<p>Contenido de confirmación</p>',
      },
    });

    const backdrop = wrapper.get('[data-testid="aurea-modal-backdrop"]');
    const dialog = wrapper.get('[role="dialog"]');

    expect(backdrop.classes()).toContain('items-end');
    expect(backdrop.classes()).toContain('sm:items-center');
    expect(dialog.attributes('aria-modal')).toBe('true');
    expect(dialog.classes()).toContain('rounded-t-[20px]');
    expect(dialog.classes()).toContain('sm:rounded-[20px]');

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(wrapper.emitted('close')).toHaveLength(1);
    expect(wrapper.emitted('update:open')?.[0]).toEqual([false]);

    await wrapper.get('[data-testid="aurea-modal-close"]').trigger('click');
    expect(wrapper.emitted('close')).toHaveLength(2);

    await backdrop.trigger('click');
    expect(wrapper.emitted('close')).toHaveLength(3);

    wrapper.unmount();
  });
});
