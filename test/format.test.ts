import { describe, expect, it } from 'vitest';
import { type EventFormValues, parseEventForm, toFormValues } from '../src/events/form.js';
import {
  formatBRL,
  formatDateTime,
  formatDateTimeLocal,
  formatPriceInput,
  parseDateTimeLocal,
  parsePriceToCents,
} from '../src/format.js';

describe('preço', () => {
  it.each([
    [0, 'R$ 0,00'],
    [5, 'R$ 0,05'],
    [10000, 'R$ 100,00'],
    [123456, 'R$ 1.234,56'],
    [100000000, 'R$ 1.000.000,00'],
  ])('formata %i como "%s", com espaço comum', (cents, text) => {
    expect(formatBRL(cents)).toBe(text);
  });

  it.each([
    ['100', 10000],
    ['100,5', 10050],
    ['100,00', 10000],
    ['100.00', 10000],
    [' 70,50 ', 7050],
    ['0,07', 7],
    ['19,99', 1999],
    ['0', 0],
  ])('lê "%s"', (text, cents) => {
    expect(parsePriceToCents(text)).toBe(cents);
  });

  it.each(['', 'abc', '-10', '10,555', '1.000', '1.000,00', '1e3', '10,', ',5', 'R$ 10'])(
    'recusa "%s"',
    (text) => {
      expect(parsePriceToCents(text)).toBeNull();
    },
  );

  it('o valor do campo de preço pode ser lido de volta', () => {
    expect(formatPriceInput(123456789)).toBe('1234567,89');
    expect(parsePriceToCents(formatPriceInput(123456789))).toBe(123456789);
  });
});

describe('data', () => {
  it('lê e exibe no horário de Brasília', () => {
    const date = parseDateTimeLocal('2027-01-15T21:00');
    expect(date?.toISOString()).toBe('2027-01-16T00:00:00.000Z');
    expect(formatDateTime(new Date('2027-01-16T00:00:00Z'))).toBe('15/01/2027 21:00');
    expect(formatDateTimeLocal(new Date('2027-01-16T00:00:00Z'))).toBe('2027-01-15T21:00');
  });

  it.each([
    '',
    'amanhã',
    '2027-01-15',
    '2027-02-31T20:00',
    '2027-02-29T20:00',
    '2027-13-01T20:00',
    '2027-01-15T24:00',
    '2027-01-15T20:60',
    '2027-01-15T20:00Z',
  ])('recusa "%s"', (text) => {
    expect(parseDateTimeLocal(text)).toBeNull();
  });

  it('aceita 29/02 em ano bissexto', () => {
    expect(parseDateTimeLocal('2028-02-29T20:00')).not.toBeNull();
  });
});

describe('formulário de evento', () => {
  const now = new Date('2027-01-01T12:00:00-03:00');
  const valid: EventFormValues = {
    name: ' Jazz ',
    startsAt: '2027-01-15T21:00',
    venue: ' Bar ',
    capacity: '2',
    price: '100,00',
  };

  it('converte os campos válidos, sem espaços nas pontas', () => {
    expect(parseEventForm(valid, now)).toEqual({
      ok: true,
      input: {
        name: 'Jazz',
        startsAt: new Date('2027-01-16T00:00:00Z'),
        venue: 'Bar',
        capacity: 2,
        priceCents: 10000,
      },
    });
  });

  const capacityError = 'A lotação precisa ser um número inteiro de 1 a 1.000.000';
  const priceError = 'O preço precisa ser maior que zero e ter até 2 casas decimais';
  it.each<[Partial<EventFormValues>, string]>([
    [{ name: '  ' }, 'Informe o nome'],
    [{ venue: '' }, 'Informe o local'],
    [{ startsAt: '' }, 'Informe uma data válida'],
    [{ startsAt: '2027-02-31T20:00' }, 'Informe uma data válida'],
    [{ startsAt: '2026-12-31T20:00' }, 'A data de início precisa estar no futuro'],
    [{ startsAt: '2027-01-01T12:00' }, 'A data de início precisa estar no futuro'],
    ...['', '0', '-1', '2.5', '2,5', 'abc', '1e3', '1000001'].map(
      (capacity): [Partial<EventFormValues>, string] => [{ capacity }, capacityError],
    ),
    ...['', '0', '0,00', '-10', '10,555', 'abc'].map(
      (price): [Partial<EventFormValues>, string] => [{ price }, priceError],
    ),
    [{ price: '1000000,01' }, 'O preço máximo é R$ 1.000.000,00'],
  ])('rejeita %o com "%s"', (invalid, message) => {
    expect(parseEventForm({ ...valid, ...invalid }, now)).toEqual({
      ok: false,
      errors: { [Object.keys(invalid)[0] ?? '']: message },
    });
  });

  it('aceita os limites e aponta todos os erros de uma vez', () => {
    const limits = { ...valid, capacity: '1000000', price: '1000000,00' };
    expect(parseEventForm(limits, now).ok).toBe(true);
    const empty = { name: '', startsAt: '', venue: '', capacity: '', price: '' };
    const result = parseEventForm(empty, now);
    expect(result.ok ? [] : Object.keys(result.errors)).toHaveLength(5);
  });

  it('o evento gravado volta ao formulário com valores aceitos', () => {
    const values = toFormValues({
      id: 'evt_1',
      organizerId: 'usr_1',
      name: 'Jazz',
      startsAt: new Date('2027-01-16T00:00:00Z'),
      venue: 'Bar',
      capacity: 2,
      priceCents: 123456,
      status: 'draft',
      occupiedSeats: 0,
    });
    expect(values).toEqual({
      name: 'Jazz',
      startsAt: '2027-01-15T21:00',
      venue: 'Bar',
      capacity: '2',
      price: '1234,56',
    });
    expect(parseEventForm(values, now).ok).toBe(true);
  });
});
