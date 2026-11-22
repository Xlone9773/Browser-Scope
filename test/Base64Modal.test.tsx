import fs from 'fs';
import path from 'path';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Base64Modal } from '../components/Base64Modal';
import { ToastProvider } from '../components/ui/Toast';
import { en } from '../utils/i18n/en';

describe('Base64Modal', () => {
  it('renders raw fingerprint Base64 payload in a read-only monospace textarea', () => {
    const samplePayload = 'eyJmcCI6ImFiYzEyMyJ9';
    render(
      <ToastProvider>
        <Base64Modal data={samplePayload} onClose={vi.fn()} t={en.base64Tool} />
      </ToastProvider>,
    );

    const textarea = screen.getByDisplayValue(samplePayload);
    expect(textarea.tagName).toBe('TEXTAREA');
    expect(textarea).toHaveAttribute('readonly');
    expect(textarea.className).toContain('font-mono');
  });

  it('keeps base textarea sans-serif rule inside @layer base so .font-mono utility wins', () => {
    const css = fs.readFileSync(path.resolve(process.cwd(), 'index.css'), 'utf8');
    expect(css).toMatch(/@layer\s+base\s*\{\s*html,\s*body,\s*button,\s*input,\s*select,\s*textarea\s*\{/);
  });
});
