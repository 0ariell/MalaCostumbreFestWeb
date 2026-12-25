import { describe, expect, it } from 'vitest';
import { birthDateIssue, dniIssue, emailIssue, maskDate, nameIssue, normalizeDni, parseBirthDate, passwordIssue } from './validation';

const EVENT = new Date('2026-11-21T02:00:00Z');

describe('validaciones de formularios', () => {
  it('mail', () => {
    expect(emailIssue('ana@gmail.com')).toBe('');
    expect(emailIssue(' ana@gmail.com ')).toBe('');
    expect(emailIssue('ana@gmail')).not.toBe('');
    expect(emailIssue('')).toBe('Escribí tu mail.');
  });
  it('DNI con puntos y espacios', () => {
    expect(normalizeDni('40.123.456')).toBe('40123456');
    expect(dniIssue('40.123.456')).toBe('');
    expect(dniIssue('1234567')).toBe('');
    expect(dniIssue('123')).not.toBe('');
    expect(dniIssue('40a23456')).not.toBe('');
  });
  it('nombre y apellido', () => {
    expect(nameIssue('Ana Pérez')).toBe('');
    expect(nameIssue('Ana')).not.toBe('');
  });
  it('fecha de nacimiento escrita a mano', () => {
    expect(maskDate('20031999')).toBe('20/03/1999');
    expect(maskDate('20/0')).toBe('20/0');
    expect(parseBirthDate('20/03/1999')).toBe('1999-03-20');
    expect(parseBirthDate('31/02/1999')).toBeNull();
    expect(birthDateIssue('20/03/1999', EVENT)).toBe('');
  });
  it('mayoría de edad al día de la fiesta', () => {
    expect(birthDateIssue('20/11/2008', EVENT)).toBe('');          // cumple 18 ese mismo día
    expect(birthDateIssue('21/11/2008', EVENT)).toMatch(/mayores de 18/); // los cumple al otro día, aunque en UTC ya lo sea
    expect(birthDateIssue('22/11/2008', EVENT)).toMatch(/mayores de 18/);
    expect(birthDateIssue('01/01/1900', EVENT)).toMatch(/año/);
  });
  it('contraseña: largo, no símbolos', () => {
    expect(passwordIssue('una frase larga')).toBe('');
    expect(passwordIssue('corta')).toMatch(/Le faltan 7/);
  });
});
