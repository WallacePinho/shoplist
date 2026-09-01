import { Box, Flex, Heading, Stack, Text } from '@chakra-ui/react';
import { ShoppingBasket } from 'lucide-react';
import type { PropsWithChildren, ReactNode } from 'react';

export interface AuthPageLayoutProps extends PropsWithChildren {
  title: string;
  description: string;
  footer?: ReactNode;
}

export function AuthPageLayout({ children, description, footer, title }: AuthPageLayoutProps) {
  return (
    <Flex
      align="center"
      bg="app.canvas"
      justify="center"
      minH="100dvh"
      px="4"
      py={{ base: '8', md: '12' }}
    >
      <Stack gap="6" maxW="28rem" width="full">
        <Stack align="center" gap="3" textAlign="center">
          <Flex
            align="center"
            bg="app.accent"
            borderRadius="floating"
            color="app.accentContrast"
            height="12"
            justify="center"
            width="12"
          >
            <ShoppingBasket aria-hidden="true" size={25} />
          </Flex>
          <Box>
            <Heading color="app.text" fontSize={{ base: '2xl', md: '3xl' }} letterSpacing="-0.02em">
              {title}
            </Heading>
            <Text color="app.muted" fontSize="sm" mt="2">
              {description}
            </Text>
          </Box>
        </Stack>

        <Box
          bg="app.surface"
          borderColor="app.border"
          borderRadius="panel"
          borderWidth="1px"
          px={{ base: '5', sm: '7' }}
          py={{ base: '6', sm: '7' }}
          shadow="panel"
        >
          {children}
        </Box>

        {footer ? (
          <Box color="app.muted" fontSize="sm" textAlign="center">
            {footer}
          </Box>
        ) : null}
      </Stack>
    </Flex>
  );
}
