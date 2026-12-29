import { Notice as SharedNotice, type NoticeProps as SharedNoticeProps } from '../../../../libs/ui/controls.tsx';
import { UiIcon } from './Icons.tsx';
import { useOptionalMulticaLocale } from '../app/locale.ts';

export type NoticeProps = Omit<SharedNoticeProps, 'classPrefix' | 'dismissIcon'>;

export function Notice({ dismissLabel, ...props }: NoticeProps) {
  const locale = useOptionalMulticaLocale();
  return (
    <SharedNotice
      {...props}
      classPrefix="multica"
      dismissLabel={dismissLabel ?? locale?.t('common.close') ?? 'Close'}
      dismissIcon={<UiIcon name="close" size={14} />}
    />
  );
}
