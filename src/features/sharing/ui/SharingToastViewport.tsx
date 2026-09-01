import { Portal, Stack, Toast, Toaster } from '@chakra-ui/react';

import { sharingToaster } from './sharingToaster';

export function SharingToastViewport() {
  return (
    <Portal>
      <Toaster insetInline={{ base: '4', md: '6' }} toaster={sharingToaster}>
        {(toast) => (
          <Toast.Root width={{ base: 'calc(100vw - 2rem)', sm: 'sm' }}>
            <Toast.Indicator />
            <Stack flex="1" gap="1" maxW="full">
              {toast.title ? <Toast.Title>{toast.title}</Toast.Title> : null}
              {toast.description ? (
                <Toast.Description>{toast.description}</Toast.Description>
              ) : null}
            </Stack>
            {toast.action ? <Toast.ActionTrigger>{toast.action.label}</Toast.ActionTrigger> : null}
            {toast.closable ? <Toast.CloseTrigger /> : null}
          </Toast.Root>
        )}
      </Toaster>
    </Portal>
  );
}
