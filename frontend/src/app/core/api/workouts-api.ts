import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { WorkoutDetail, WorkoutSummary } from '../models/workout';

@Injectable({ providedIn: 'root' })
export class WorkoutsApi {
  private readonly http = inject(HttpClient);

  /** Todas las sesiones de un mes ("aaaa-mm"), para el calendario. */
  async month(month: string): Promise<WorkoutSummary[]> {
    const params = new HttpParams().set('month', month);
    return (await firstValueFrom(this.http.get<{ data: WorkoutSummary[] }>('/api/workouts', { params }))).data;
  }

  async get(id: string): Promise<WorkoutDetail> {
    return (await firstValueFrom(this.http.get<{ data: WorkoutDetail }>(`/api/workouts/${id}`))).data;
  }
}
