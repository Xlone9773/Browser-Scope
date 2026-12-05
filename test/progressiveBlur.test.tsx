import fs from 'fs';
import path from 'path';
import { transform as lightningTransform } from 'lightningcss';
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';
import { ProgressiveBlur } from '../components/ui/ProgressiveBlur';
import { ToastProvider } from '../components/ui/Toast';
import { SettingsModal } from '../components/SettingsModal';
import { AboutModal } from '../components/AboutModal';
import { SearchBarAndTabs } from '../components/layout/SearchBarAndTabs';
import { en } from '../utils/i18n/en';
import {
  buildProgressiveBlurCssVars,
  isValidInterfaceMaterial,
  resolveInterfaceMaterialState,
  resolveProgressiveBlurState,
  supportsBackdropFilter,
  supportsProgressiveBlur,
} from '../utils/progressiveBlur';

describe('InterfaceMaterial (Opaque / Backdrop Blur / Progressive Blur), Settings & Surfaces', () => {
  const originalCss = globalThis.CSS;
  const originalScrollIntoView = Element.prototype.scrollIntoView;

  afterEach(() => {
    vi.restoreAllMocks();
    Element.prototype.scrollIntoView = originalScrollIntoView;
    if (originalCss === undefined) {
      delete (globalThis as { CSS?: typeof CSS }).CSS;
    } else {
      Object.defineProperty(globalThis, 'CSS', {
        value: originalCss,
        configurable: true,
        writable: true,
      });
    }
  });

  it('detects backdrop-filter and progressive-blur support independently', () => {
    expect(supportsBackdropFilter(null)).toBe(false);
    expect(supportsBackdropFilter((prop) => prop === 'backdrop-filter')).toBe(true);
    expect(supportsBackdropFilter((prop) => prop === '-webkit-backdrop-filter')).toBe(true);
    expect(supportsBackdropFilter((prop) => prop === 'mask-image')).toBe(false);

    expect(supportsProgressiveBlur(null)).toBe(false);
    expect(
      supportsProgressiveBlur((prop) => prop === 'backdrop-filter' || prop === 'mask-image'),
    ).toBe(true);
    expect(
      supportsProgressiveBlur(
        (prop) => prop === '-webkit-backdrop-filter' || prop === '-webkit-mask-image',
      ),
    ).toBe(true);
    expect(supportsProgressiveBlur((prop) => prop === 'backdrop-filter')).toBe(false);
    expect(supportsProgressiveBlur((prop) => prop === 'mask-image')).toBe(false);
  });

  it('validates interface material values and resolves tri-state capability matrix', () => {
    expect(isValidInterfaceMaterial('opaque')).toBe(true);
    expect(isValidInterfaceMaterial('backdrop')).toBe(true);
    expect(isValidInterfaceMaterial('progressive')).toBe(true);
    expect(isValidInterfaceMaterial('glass')).toBe(false);
    expect(isValidInterfaceMaterial(null)).toBe(false);

    expect(
      resolveInterfaceMaterialState({
        isBackdropSupported: true,
        isProgressiveSupported: true,
        disableBlur: false,
        interfaceMaterial: 'progressive',
      }),
    ).toEqual({
      isBackdropSupported: true,
      isProgressiveSupported: true,
      isBlockedByDisableBlur: false,
      isControlDisabled: false,
      selectedMaterial: 'progressive',
      effectiveMaterial: 'progressive',
    });

    expect(
      resolveInterfaceMaterialState({
        isBackdropSupported: true,
        isProgressiveSupported: true,
        disableBlur: false,
        interfaceMaterial: 'backdrop',
      }).effectiveMaterial,
    ).toBe('backdrop');

    expect(
      resolveInterfaceMaterialState({
        isBackdropSupported: true,
        isProgressiveSupported: true,
        disableBlur: false,
        interfaceMaterial: 'opaque',
      }).effectiveMaterial,
    ).toBe('opaque');

    // Graceful degradation when mask-image is missing but backdrop-filter works
    expect(
      resolveInterfaceMaterialState({
        isBackdropSupported: true,
        isProgressiveSupported: false,
        disableBlur: false,
        interfaceMaterial: 'progressive',
      }),
    ).toEqual({
      isBackdropSupported: true,
      isProgressiveSupported: false,
      isBlockedByDisableBlur: false,
      isControlDisabled: false,
      selectedMaterial: 'progressive',
      effectiveMaterial: 'backdrop',
    });

    // Browser has no backdrop-filter support
    expect(
      resolveInterfaceMaterialState({
        isBackdropSupported: false,
        isProgressiveSupported: false,
        disableBlur: false,
        interfaceMaterial: 'backdrop',
      }),
    ).toEqual({
      isBackdropSupported: false,
      isProgressiveSupported: false,
      isBlockedByDisableBlur: false,
      isControlDisabled: true,
      selectedMaterial: 'backdrop',
      effectiveMaterial: 'opaque',
    });

    // Global disableBlur suspends both backdrop and progressive materials
    expect(
      resolveInterfaceMaterialState({
        isBackdropSupported: true,
        isProgressiveSupported: true,
        disableBlur: true,
        interfaceMaterial: 'backdrop',
      }),
    ).toEqual({
      isBackdropSupported: true,
      isProgressiveSupported: true,
      isBlockedByDisableBlur: true,
      isControlDisabled: true,
      selectedMaterial: 'backdrop',
      effectiveMaterial: 'opaque',
    });

    // Legacy progressive state helper compatibility
    expect(
      resolveProgressiveBlurState({
        isSupported: true,
        disableBlur: false,
        enableProgressiveBlur: true,
      }).isEffectActive,
    ).toBe(true);
  });

  it('builds clamped CSS variables with staggered feather stops strictly inside bounds', () => {
    const vars = buildProgressiveBlurCssVars({
      direction: 'to bottom',
      baseBlur: -4,
      maxBlur: 14,
      maskStart: '46%',
      maskEnd: '98%',
      overlayAlpha: 1.5,
    });
    expect(vars['--pb-base-blur']).toBe('0px');
    expect(vars['--pb-mid-blur']).toBe('5px');
    expect(vars['--pb-max-blur']).toBe('14px');
    expect(vars['--pb-mask-start']).toBe('46%');
    expect(vars['--pb-mask-end']).toBe('98%');
    expect(vars['--pb-overlay-alpha']).toBe('1');
    expect(parseFloat(vars['--pb-peak-end'])).toBeLessThan(98);
  });

  it('renders progressive, backdrop, and opaque layers distinctly and obeys disabled override', () => {
    Object.defineProperty(globalThis, 'CSS', {
      value: { supports: () => true },
      configurable: true,
      writable: true,
    });

    const { container, rerender } = render(
      <ProgressiveBlur material="progressive" disabled={false} baseBlur={0} maxBlur={14} />,
    );

    expect(container.querySelector('[data-progressive-blur="active"]')).not.toBeNull();
    expect(container.querySelector('.progressive-blur-base')).toBeNull();
    expect(container.querySelector('.progressive-blur-feather')).not.toBeNull();
    expect(container.querySelector('.progressive-blur-layer')).not.toBeNull();
    expect(container.querySelector('.progressive-blur-scrim')).not.toBeNull();

    rerender(
      <ProgressiveBlur
        material="backdrop"
        disabled={false}
        maxBlur={14}
        backdropClassName="border-b"
      />,
    );
    const backdropEl = container.querySelector('[data-progressive-blur="backdrop"]');
    expect(backdropEl).not.toBeNull();
    expect(backdropEl?.className).toContain('progressive-blur-backdrop');
    expect(backdropEl?.className).toContain('border-b');
    expect(container.querySelector('.progressive-blur-feather')).toBeNull();

    rerender(<ProgressiveBlur material="backdrop" disabled={true} maxBlur={14} />);
    expect(container.querySelector('[data-progressive-blur="backdrop"]')).toBeNull();
    expect(container.querySelector('[data-progressive-blur="fallback"]')).not.toBeNull();

    rerender(<ProgressiveBlur material="opaque" disabled={false} />);
    expect(container.querySelector('[data-progressive-blur="fallback"]')).not.toBeNull();
  });

  it('AppearanceTab renders Interface Material dropdown, switches 3 materials, and enforces capability & disableBlur rules', async () => {
    const { AppearanceTab } = await import('../components/settings/AppearanceTab');
    const updateMaterial = vi.fn();

    const baseProps = {
      t: en.settings.general,
      themeColor: 'indigo' as const,
      setThemeColor: vi.fn(),
      animationStyle: 'slide-up',
      setAnimationStyle: vi.fn(),
      simpleMode: false,
      toggleSimpleMode: vi.fn(),
      hideScrollbar: false,
      toggleHideScrollbar: vi.fn(),
      globalHideScrollbar: false,
      toggleGlobalHideScrollbar: vi.fn(),
      disableBlur: false,
      toggleDisableBlur: vi.fn(),
      interfaceMaterial: 'progressive' as const,
      updateInterfaceMaterial: updateMaterial,
      disableAnimations: false,
      toggleDisableAnimations: vi.fn(),
      disableTabAnimations: false,
      toggleDisableTabAnimations: vi.fn(),
      fastAnimations: false,
      toggleFastAnimations: vi.fn(),
      collapseHeader: false,
      toggleCollapseHeader: vi.fn(),
      showTabs: true,
      toggleShowTabs: vi.fn(),
      showSearch: true,
      toggleShowSearch: vi.fn(),
      translationDict: en,
      hiddenCards: [],
      setHiddenCards: vi.fn(),
      restoreAllNotifications: vi.fn(),
      dismissedNotificationsCount: 0,
      showQuickSummary: true,
      toggleShowQuickSummary: vi.fn(),
      bodyFont: 'default',
      updateBodyFont: vi.fn(),
      modalTitleFont: 'default',
      updateModalTitleFont: vi.fn(),
      codeFont: 'default',
      updateCodeFont: vi.fn(),
      lang: 'en',
      fontFix: false,
      toggleFontFix: vi.fn(),
    };

    // 1. No backdrop-filter support -> locked to opaque & disabled
    Object.defineProperty(globalThis, 'CSS', {
      value: { supports: () => false },
      configurable: true,
      writable: true,
    });

    const { unmount } = render(
      <ToastProvider>
        <AppearanceTab {...baseProps} />
      </ToastProvider>,
    );
    const materialSelectUnsupported = screen.getByRole('button', {
      name: en.settings.general.interfaceMaterial.title,
    });
    expect(materialSelectUnsupported).toBeDisabled();
    expect(materialSelectUnsupported).toHaveTextContent(
      en.settings.general.interfaceMaterial.options.opaque,
    );
    expect(
      screen.getByText(en.settings.general.interfaceMaterial.unsupportedBackdropHint),
    ).toBeInTheDocument();
    unmount();

    // 2. Backdrop supported but mask-image missing -> dropdown active, Progressive option disabled
    Object.defineProperty(globalThis, 'CSS', {
      value: { supports: (prop: string) => prop === 'backdrop-filter' },
      configurable: true,
      writable: true,
    });

    const { unmount: unmountPartial } = render(
      <ToastProvider>
        <AppearanceTab {...baseProps} interfaceMaterial="progressive" />
      </ToastProvider>,
    );
    const materialSelectPartial = screen.getByRole('button', {
      name: en.settings.general.interfaceMaterial.title,
    });
    expect(materialSelectPartial).not.toBeDisabled();
    expect(materialSelectPartial).toHaveTextContent(
      en.settings.general.interfaceMaterial.options.backdrop,
    );
    expect(
      screen.getByText(en.settings.general.interfaceMaterial.unsupportedProgressiveHint),
    ).toBeInTheDocument();
    fireEvent.click(materialSelectPartial);
    const progressiveDisabledOpt = screen.getByRole('button', {
      name: en.settings.general.interfaceMaterial.options.progressive,
    });
    expect(progressiveDisabledOpt).toBeDisabled();
    unmountPartial();

    // 3. Full support -> switch between Backdrop Blur and Opaque, then check disableBlur lock
    Object.defineProperty(globalThis, 'CSS', {
      value: { supports: () => true },
      configurable: true,
      writable: true,
    });

    const { rerender } = render(
      <ToastProvider>
        <AppearanceTab {...baseProps} interfaceMaterial="progressive" />
      </ToastProvider>,
    );
    const materialSelectSupported = screen.getByRole('button', {
      name: en.settings.general.interfaceMaterial.title,
    });
    expect(materialSelectSupported).not.toBeDisabled();
    expect(materialSelectSupported).toHaveTextContent(
      en.settings.general.interfaceMaterial.options.progressive,
    );

    fireEvent.click(materialSelectSupported);
    fireEvent.click(
      screen.getByRole('button', {
        name: en.settings.general.interfaceMaterial.options.backdrop,
      }),
    );
    expect(updateMaterial).toHaveBeenCalledWith('backdrop');

    fireEvent.click(materialSelectSupported);
    fireEvent.click(
      screen.getByRole('button', {
        name: en.settings.general.interfaceMaterial.options.opaque,
      }),
    );
    expect(updateMaterial).toHaveBeenCalledWith('opaque');

    rerender(
      <ToastProvider>
        <AppearanceTab {...baseProps} disableBlur={true} interfaceMaterial="progressive" />
      </ToastProvider>,
    );
    const materialSelectPaused = screen.getByRole('button', {
      name: en.settings.general.interfaceMaterial.title,
    });
    expect(materialSelectPaused).toBeDisabled();
    expect(materialSelectPaused).toHaveTextContent(
      en.settings.general.interfaceMaterial.options.opaque,
    );
    expect(
      screen.getByText(en.settings.general.interfaceMaterial.disabledByBlurHint),
    ).toBeInTheDocument();
  });

  it('SettingsModal mounts mobile-only tab backing plate across progressive, backdrop, opaque and disableBlur', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    Object.defineProperty(globalThis, 'CSS', {
      value: { supports: () => true },
      configurable: true,
      writable: true,
    });

    const settingsBaseProps = {
      onClose: vi.fn(),
      t: en,
      themeColor: 'indigo',
      setThemeColor: vi.fn(),
      animationStyle: 'slide-up',
      setAnimationStyle: vi.fn(),
      simpleMode: false,
      toggleSimpleMode: vi.fn(),
      hideScrollbar: false,
      toggleHideScrollbar: vi.fn(),
      globalHideScrollbar: false,
      toggleGlobalHideScrollbar: vi.fn(),
      timeFormat: '24' as const,
      setTimeFormat: vi.fn(),
      disableBlur: false,
      toggleDisableBlur: vi.fn(),
      interfaceMaterial: 'progressive' as const,
      updateInterfaceMaterial: vi.fn(),
      disableAnimations: false,
      toggleDisableAnimations: vi.fn(),
      disableTabAnimations: false,
      toggleDisableTabAnimations: vi.fn(),
      fastAnimations: false,
      toggleFastAnimations: vi.fn(),
      collapseHeader: false,
      toggleCollapseHeader: vi.fn(),
      showTabs: true,
      toggleShowTabs: vi.fn(),
      showSearch: true,
      toggleShowSearch: vi.fn(),
      imageExportScale: 2,
      updateImageExportScale: vi.fn(),
      pdfExportFormat: 'a4' as const,
      updatePdfExportFormat: vi.fn(),
      pdfExportFont: 'auto' as const,
      updatePdfExportFont: vi.fn(),
      searchScope: 'all' as const,
      updateSearchScope: vi.fn(),
      searchMode: 'fuzzy' as const,
      updateSearchMode: vi.fn(),
      hiddenCards: [],
      setHiddenCards: vi.fn(),
      restoreAllNotifications: vi.fn(),
      dismissedNotificationsCount: 0,
      showQuickSummary: true,
      toggleShowQuickSummary: vi.fn(),
      lang: 'en',
      bodyFont: 'default',
      updateBodyFont: vi.fn(),
      modalTitleFont: 'default',
      updateModalTitleFont: vi.fn(),
      codeFont: 'default',
      updateCodeFont: vi.fn(),
      isDevToolsFloating: false,
      setDevToolsFloating: vi.fn(),
    };

    const { rerender } = render(
      <ToastProvider>
        <SettingsModal {...settingsBaseProps} />
      </ToastProvider>,
    );

    // SettingsModal lazy-loads its tab components; let those promises settle
    // inside act so React does not report "a suspended resource finished
    // loading" outside of it.
    await act(async () => {});

    const activeBackdrop = document.body.querySelector('[data-progressive-blur="active"]');
    expect(activeBackdrop).not.toBeNull();
    expect(activeBackdrop?.className).toContain('md:hidden');

    rerender(
      <ToastProvider>
        <SettingsModal {...settingsBaseProps} interfaceMaterial="backdrop" />
      </ToastProvider>,
    );
    const uniformBackdrop = document.body.querySelector('[data-progressive-blur="backdrop"]');
    expect(uniformBackdrop).not.toBeNull();
    expect(uniformBackdrop?.className).toContain('md:hidden');
    expect(uniformBackdrop?.className).not.toContain('-bottom-8');

    rerender(
      <ToastProvider>
        <SettingsModal {...settingsBaseProps} interfaceMaterial="opaque" />
      </ToastProvider>,
    );
    expect(document.body.querySelector('[data-progressive-blur="active"]')).toBeNull();
    expect(document.body.querySelector('[data-progressive-blur="backdrop"]')).toBeNull();
    const fallbackBackdrop = document.body.querySelector('[data-progressive-blur="fallback"]');
    expect(fallbackBackdrop).not.toBeNull();
    expect(fallbackBackdrop?.className).toContain('md:hidden');

    rerender(
      <ToastProvider>
        <SettingsModal {...settingsBaseProps} disableBlur={true} interfaceMaterial="backdrop" />
      </ToastProvider>,
    );
    expect(document.body.querySelector('[data-progressive-blur="backdrop"]')).toBeNull();
    expect(document.body.querySelector('[data-progressive-blur="fallback"]')).not.toBeNull();
  });

  it('SearchBarAndTabs switches cleanly between progressive, backdrop, and opaque materials', () => {
    Object.defineProperty(globalThis, 'CSS', {
      value: { supports: () => true },
      configurable: true,
      writable: true,
    });

    const tabs = [
      { id: 'all' as const, label: 'All', icon: <span>A</span> },
      { id: 'browser' as const, label: 'Browser', icon: <span>B</span> },
    ];

    const baseSearchProps = {
      showSearch: true,
      showTabs: true,
      showSearchSettings: false,
      setShowSearchSettings: vi.fn(),
      handleSearch: vi.fn(),
      searchScope: 'all' as const,
      updateSearchScope: vi.fn(),
      searchMode: 'fuzzy' as const,
      updateSearchMode: vi.fn(),
      availableTabs: tabs,
      activeTab: 'all' as const,
      setActiveTab: vi.fn(),
      setSlideDirection: vi.fn(),
      tabsContainerRef: { current: null },
      activeTabRef: { current: null },
      themeColor: 'indigo',
      disableBlur: false,
      interfaceMaterial: 'progressive' as const,
      t: en,
    };

    const { container, rerender } = render(<SearchBarAndTabs {...baseSearchProps} />);

    const activeBlur = container.querySelector('[data-progressive-blur="active"]') as HTMLElement | null;
    expect(activeBlur).not.toBeNull();
    expect(activeBlur?.style.getPropertyValue('--pb-mask-start')).toBe('68%');
    expect(activeBlur?.className).toContain('-bottom-7');

    rerender(<SearchBarAndTabs {...baseSearchProps} showSearchSettings={true} />);
    const expandedBlur = container.querySelector('[data-progressive-blur="active"]') as HTMLElement | null;
    expect(expandedBlur?.style.getPropertyValue('--pb-mask-start')).toBe('78%');

    rerender(<SearchBarAndTabs {...baseSearchProps} interfaceMaterial="backdrop" />);
    const backdropBlur = container.querySelector('[data-progressive-blur="backdrop"]') as HTMLElement | null;
    expect(backdropBlur).not.toBeNull();
    expect(backdropBlur?.className).not.toContain('-bottom-7');
    expect(backdropBlur?.className).toContain('border-b');

    rerender(<SearchBarAndTabs {...baseSearchProps} interfaceMaterial="opaque" />);
    expect(container.querySelector('[data-progressive-blur="active"]')).toBeNull();
    expect(container.querySelector('[data-progressive-blur="backdrop"]')).toBeNull();
    expect(container.querySelector('[data-progressive-blur="fallback"]')).not.toBeNull();

    rerender(<SearchBarAndTabs {...baseSearchProps} disableBlur={true} interfaceMaterial="backdrop" />);
    expect(container.querySelector('[data-progressive-blur="backdrop"]')).toBeNull();
    expect(container.querySelector('[data-progressive-blur="fallback"]')).not.toBeNull();
  });

  it('AboutModal handles progressive, backdrop, and opaque scroll-edge overlays cleanly', () => {
    Object.defineProperty(globalThis, 'CSS', {
      value: { supports: () => true },
      configurable: true,
      writable: true,
    });

    const { rerender } = render(
      <AboutModal
        onClose={vi.fn()}
        t={en.aboutModal}
        disableBlur={false}
        interfaceMaterial="progressive"
      />,
    );

    const activeLayers = Array.from(
      document.body.querySelectorAll('[data-progressive-blur="active"]'),
    ) as HTMLElement[];
    expect(activeLayers).toHaveLength(2);
    expect(activeLayers[0].style.getPropertyValue('--pb-direction')).toBe('to bottom');
    expect(activeLayers[0].style.getPropertyValue('--pb-overlay-alpha')).toBe('0');
    expect(activeLayers[1].style.getPropertyValue('--pb-direction')).toBe('to top');
    expect(activeLayers[1].style.getPropertyValue('--pb-overlay-alpha')).toBe('0.8');

    const scrollContainer = activeLayers[0].parentElement?.querySelector('.overflow-y-auto') as HTMLElement | null;
    expect(scrollContainer).not.toBeNull();
    if (scrollContainer) {
      Object.defineProperty(scrollContainer, 'scrollTop', { value: 260, configurable: true });
      fireEvent.scroll(scrollContainer);
    }

    const updatedTopLayer = document.body.querySelector('[data-progressive-blur="active"]') as HTMLElement | null;
    expect(updatedTopLayer?.style.getPropertyValue('--pb-overlay-alpha')).toBe('0.78');

    rerender(
      <AboutModal
        onClose={vi.fn()}
        t={en.aboutModal}
        disableBlur={false}
        interfaceMaterial="backdrop"
      />,
    );
    const backdropLayers = Array.from(
      document.body.querySelectorAll('[data-progressive-blur="backdrop"]'),
    ) as HTMLElement[];
    expect(backdropLayers).toHaveLength(2);
    expect(backdropLayers[0].className).toContain('border-b');
    expect(backdropLayers[1].className).toContain('border-t');

    rerender(
      <AboutModal
        onClose={vi.fn()}
        t={en.aboutModal}
        disableBlur={true}
        interfaceMaterial="progressive"
      />,
    );
    expect(document.body.querySelectorAll('[data-progressive-blur="active"]')).toHaveLength(0);
    expect(document.body.querySelectorAll('[data-progressive-blur="fallback"]')).toHaveLength(2);
  });

  it('preserves standard backdrop-filter and mask-image properties after LightningCSS production minification', () => {
    const rawCss = fs.readFileSync(path.resolve(process.cwd(), 'index.css'), 'utf8');
    const customCss = rawCss.slice(rawCss.indexOf('.progressive-blur-fallback'));
    const minified = lightningTransform({
      filename: 'index.css',
      code: Buffer.from(customCss, 'utf8'),
      minify: true,
      targets: {
        chrome: 111 << 16,
        firefox: 120 << 16,
        safari: 15 << 16,
      },
    }).code.toString();

    const backdropStart = minified.indexOf('.progressive-blur-backdrop{');
    expect(backdropStart).toBeGreaterThanOrEqual(0);
    const backdropRule = minified.slice(backdropStart, minified.indexOf('}', backdropStart) + 1);
    expect(backdropRule).toMatch(/(?:^|[;{])backdrop-filter:blur\(/);

    for (const selector of ['.progressive-blur-base{', '.progressive-blur-feather{', '.progressive-blur-layer{']) {
      const start = minified.indexOf(selector);
      expect(start).toBeGreaterThanOrEqual(0);
      const ruleBody = minified.slice(start, minified.indexOf('}', start) + 1);
      expect(ruleBody).toMatch(/(?:^|[;{])backdrop-filter:blur\(/);
      expect(ruleBody).toMatch(/(?:^|[;{])mask-image:linear-gradient\(/);
    }

    const noBlurStart = minified.indexOf('body.no-blur .progressive-blur-backdrop');
    expect(noBlurStart).toBeGreaterThanOrEqual(0);
    const noBlurRule = minified.slice(noBlurStart, minified.indexOf('}', noBlurStart) + 1);
    expect(noBlurRule).toMatch(/(?:^|[;{])backdrop-filter:none/);
    expect(noBlurRule).toMatch(/(?:^|[;{])mask-image:none/);
  });
});
