import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GymMachinesApi } from './gym-machines-api';

describe('GymMachinesApi', () => {
  let api: GymMachinesApi;
  let mock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(GymMachinesApi);
    mock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => mock.verify());

  it('lists active machines and archived ones on demand', async () => {
    const active = api.list();
    const req = mock.expectOne((r) => r.url === '/api/gym-machines');
    expect(req.request.params.has('archived')).toBe(false);
    req.flush({ data: [{ id: 1, name: 'Roja' }] });
    expect(await active).toEqual([{ id: 1, name: 'Roja' }]);

    const all = api.list(true);
    const archivedReq = mock.expectOne((r) => r.url === '/api/gym-machines');
    expect(archivedReq.request.params.get('archived')).toBe('1');
    archivedReq.flush({ data: [] });
    expect(await all).toEqual([]);
  });

  it('archives a machine', async () => {
    const result = api.archive(3);
    const req = mock.expectOne('/api/gym-machines/3/archive');
    expect(req.request.method).toBe('POST');
    req.flush({ data: { id: 3 } });
    expect(await result).toEqual({ id: 3 });
  });
});
