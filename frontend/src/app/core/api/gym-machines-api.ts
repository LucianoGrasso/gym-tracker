import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { GymMachine, GymMachineInput } from '../models/gym-machine';

interface Data<T> {
  data: T;
}

@Injectable({ providedIn: 'root' })
export class GymMachinesApi {
  private readonly http = inject(HttpClient);

  async list(archived = false): Promise<GymMachine[]> {
    const params = archived ? new HttpParams().set('archived', '1') : new HttpParams();
    return (await firstValueFrom(this.http.get<Data<GymMachine[]>>('/api/gym-machines', { params }))).data;
  }

  async create(input: GymMachineInput): Promise<GymMachine> {
    return (await firstValueFrom(this.http.post<Data<GymMachine>>('/api/gym-machines', input))).data;
  }

  async update(id: number, input: GymMachineInput): Promise<GymMachine> {
    return (await firstValueFrom(this.http.put<Data<GymMachine>>(`/api/gym-machines/${id}`, input))).data;
  }

  async remove(id: number): Promise<void> {
    await firstValueFrom(this.http.delete(`/api/gym-machines/${id}`));
  }

  async archive(id: number): Promise<GymMachine> {
    return (await firstValueFrom(this.http.post<Data<GymMachine>>(`/api/gym-machines/${id}/archive`, {}))).data;
  }

  async restore(id: number): Promise<GymMachine> {
    return (await firstValueFrom(this.http.post<Data<GymMachine>>(`/api/gym-machines/${id}/restore`, {}))).data;
  }
}
