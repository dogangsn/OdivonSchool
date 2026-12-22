import { Injectable, inject } from '@angular/core';
import { Functions, httpsCallableFromURL } from '@angular/fire/functions';
import { apiUrl } from '../utils/api-url';
import { environment } from '../../../environments/environment';
import { Slide } from '../../models/presentation';

export type AssistantTask = 'plan' | 'written' | 'deck' | 'parent' | 'rubric' | 'activity' | 'chat';

export interface AssistantRequest {
  task: AssistantTask;
  grade: number | null;
  subject: string;
  topic: string;
  details: string;
  minutes?: number | null;
  count?: number | null;
}

export interface AssistantReply {
  task: AssistantTask;
  text?: string;
  written?: { prompt: string; points: number; answer: string }[];
  deck?: { title: string; slides: Slide[] };
  used: number;
  limit: number;
}

export const WRITTEN_DRAFT_KEY = 'odv-written-draft';

@Injectable({ providedIn: 'root' })
export class TeacherAssistantService {
  private functions = inject(Functions);
  readonly enabled = environment.aiEnabled;

  async ask(req: AssistantRequest): Promise<AssistantReply> {
    const call = httpsCallableFromURL<AssistantRequest, AssistantReply>(this.functions, apiUrl('teacherAssistant'), {
      timeout: 90_000,
    });
    return (await call(req)).data;
  }
}
