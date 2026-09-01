import { Button, CloseButton, Dialog, Portal, Text } from '@chakra-ui/react';
import { useRef } from 'react';

export type ConfirmDialogTone = 'danger' | 'warning' | 'neutral';

export type ConfirmDialogProps = {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmDialogTone;
  confirming?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

const tonePalette: Record<ConfirmDialogTone, string> = {
  danger: 'red',
  warning: 'orange',
  neutral: 'teal',
};

export function ConfirmDialog({
  cancelLabel = 'Cancelar',
  confirmLabel = 'Confirmar',
  confirming = false,
  description,
  onCancel,
  onConfirm,
  open,
  title,
  tone = 'danger',
}: ConfirmDialogProps) {
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  return (
    <Dialog.Root
      closeOnEscape={!confirming}
      closeOnInteractOutside={!confirming}
      initialFocusEl={() => cancelButtonRef.current}
      lazyMount
      onOpenChange={({ open: nextOpen }) => {
        if (!nextOpen && open) onCancel();
      }}
      open={open}
      role="alertdialog"
      unmountOnExit
    >
      <Portal>
        <Dialog.Backdrop backdropFilter="blur(2px)" />
        <Dialog.Positioner p="4">
          <Dialog.Content bg="app.elevated" borderRadius="floating" maxW="md" shadow="floating">
            <Dialog.Header pr="12">
              <Dialog.Title color="app.text">{title}</Dialog.Title>
            </Dialog.Header>
            <Dialog.Body>
              <Dialog.Description asChild>
                <Text color="app.muted">{description}</Text>
              </Dialog.Description>
            </Dialog.Body>
            <Dialog.Footer gap="3">
              <Dialog.ActionTrigger asChild>
                <Button disabled={confirming} ref={cancelButtonRef} variant="outline">
                  {cancelLabel}
                </Button>
              </Dialog.ActionTrigger>
              <Button
                colorPalette={tonePalette[tone]}
                loading={confirming}
                loadingText="Aguarde..."
                onClick={onConfirm}
              >
                {confirmLabel}
              </Button>
            </Dialog.Footer>
            {!confirming ? (
              <Dialog.CloseTrigger asChild>
                <CloseButton aria-label="Fechar confirmação" size="sm" />
              </Dialog.CloseTrigger>
            ) : null}
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
