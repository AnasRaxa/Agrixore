import { todayInPakistan, type AdminNoticeDto, type NoticeDto, type NoticeInput, type NoticeStatus } from '@agrixore/shared';
import { notFoundError } from '../admin/errors';
import type { NoticeRepo } from './repo';

/** Kisan Board: farmers read published notices; the admin writes, publishes, edits and deletes them. */
export class NoticeService {
  constructor(
    private readonly repo: NoticeRepo,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** What phones download. Ranking by the farmer's area happens on the phone, so the server never learns where anyone is. */
  listPublic(): Promise<NoticeDto[]> {
    return this.repo.listPublic(todayInPakistan(this.now()));
  }

  listAll(status?: NoticeStatus): Promise<AdminNoticeDto[]> {
    return this.repo.listAll({ status });
  }

  create(input: NoticeInput, editor: string): Promise<AdminNoticeDto> {
    return this.repo.create(input, editor, this.now());
  }

  async update(id: string, input: NoticeInput, editor: string): Promise<AdminNoticeDto> {
    const saved = await this.repo.update(id, input, editor, this.now());
    if (!saved) throw notFoundError('That notice was not found. It may have been deleted.');
    return saved;
  }

  async remove(id: string): Promise<void> {
    if (!(await this.repo.delete(id))) throw notFoundError('That notice was not found. It may already be deleted.');
  }
}
