import { NovelCreateForm } from './NovelCreateForm.tsx';
import type { NovelLibraryBridge } from './novel-library-model.ts';

export function NovelCreateDialog(props: NovelLibraryBridge & {
  attempts: Map<string, string>;
  onClose: () => void;
  onCreated: () => void;
}) {
  return <NovelCreateForm {...props} mode="blank" />;
}
