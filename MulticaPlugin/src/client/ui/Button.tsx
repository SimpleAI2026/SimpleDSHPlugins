import { forwardRef } from 'react';
import { Button as SharedButton, type ButtonProps as SharedButtonProps } from '../../../../libs/ui/controls.tsx';

export type { ButtonVariant } from '../../../../libs/ui/controls.tsx';
export type ButtonProps = Omit<SharedButtonProps, 'classPrefix'>;

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(props, ref) {
  return <SharedButton {...props} ref={ref} classPrefix="multica" />;
});
