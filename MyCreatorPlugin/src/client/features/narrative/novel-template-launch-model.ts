import { isNovelTemplateId, isNovelTemplateVersion, type NovelTemplateId, type NovelTemplateOption } from '../../../shared/novel-template.ts';
import type { NovelWorkCard } from './novel-library-model.ts';

export function isTemplateOption(value: unknown): value is NovelTemplateOption {
  if (!value || typeof value !== 'object') return false;
  const option = value as Partial<NovelTemplateOption>;
  return isNovelTemplateId(option.id) && isNovelTemplateVersion(option.version)
    && typeof option.structureKey === 'string' && !!option.structureKey
    && typeof option.labelKey === 'string' && typeof option.descriptionKey === 'string';
}

export function isTemplateWork(value: unknown, templateId: NovelTemplateId): value is NovelWorkCard {
  if (!value || typeof value !== 'object') return false;
  const work = value as Partial<NovelWorkCard>;
  return work.templateId === templateId && typeof work.novelId === 'string' && !!work.novelId
    && typeof work.title === 'string' && typeof work.workspaceId === 'string'
    && typeof work.hasCover === 'boolean' && typeof work.available === 'boolean';
}
