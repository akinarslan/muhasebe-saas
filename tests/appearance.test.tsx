import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { APPEARANCE_BOOTSTRAP, APPEARANCE_RULES, DEFAULT_APPEARANCE, normalizeAppearance, parseAppearance } from '../src/lib/appearance';
import { AppearancePanel, AppearanceRuntime } from '../src/components/appearance-settings';
afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); });
describe('UI01 browser preferences', () => {
  it('rejects malformed and unsupported values without retaining unrelated data', () => {
    expect(parseAppearance('{', null)).toEqual(DEFAULT_APPEARANCE);
    expect(normalizeAppearance({version: 1, fontSize: 999, scale: -2, density: 'bad', theme: 'bad', token: 'discard'})).toEqual(DEFAULT_APPEARANCE);
    expect(parseAppearance(null, 'dark').theme).toBe('dark');
  });
  it('applies persisted preferences before paint using the same whitelist', () => {
    localStorage.setItem(APPEARANCE_RULES.key, JSON.stringify({...DEFAULT_APPEARANCE, fontSize:20, scale:150, theme:'dark'}));
    Function(APPEARANCE_BOOTSTRAP)();
    expect(document.documentElement.style.getPropertyValue('--ui-scale')).toBe('1.5');
    expect(document.documentElement.style.getPropertyValue('--ui-text-factor')).toBe('1.25');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
  it('still applies preferences when browser storage is blocked', () => {
    render(<AppearancePanel/>);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    fireEvent.change(screen.getAllByRole('combobox')[0], {target:{value:'18'}});
    expect(document.documentElement.style.getPropertyValue('--ui-text-factor')).toBe('1.125');
    expect(screen.getByRole('alert').textContent).toContain('kaydedilemedi');
  });
  it('changes independent controls immediately, persists only appearance and resets', () => {
    render(<><AppearanceRuntime/><AppearancePanel/></>);
    const controls = screen.getAllByRole('combobox');
    fireEvent.change(controls[0], {target:{value:'20'}});
    fireEvent.change(controls[1], {target:{value:'150'}});
    fireEvent.change(controls[2], {target:{value:'comfortable'}});
    fireEvent.change(controls[3], {target:{value:'dark'}});
    expect(JSON.parse(localStorage.getItem(APPEARANCE_RULES.key)!)).toEqual({...DEFAULT_APPEARANCE,fontSize:20,scale:150,density:'comfortable',theme:'dark'});
    expect(document.documentElement.style.getPropertyValue('--ui-text-factor')).toBe('1.25');
    expect(document.documentElement.dataset.density).toBe('comfortable');
    cleanup(); render(<AppearancePanel/>);
    expect((screen.getAllByRole('combobox')[0] as HTMLSelectElement).value).toBe('20');
    fireEvent.click(screen.getByRole('button',{name:'Varsayılan ayarlara dön'}));
    expect(JSON.parse(localStorage.getItem(APPEARANCE_RULES.key)!)).toEqual(DEFAULT_APPEARANCE);
  });
});
