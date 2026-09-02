import { Box, Flex, Heading, Stack, Text } from '@chakra-ui/react';
import type { ReactNode } from 'react';

export type PageHeaderProps = {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
};

export function PageHeader({ actions, description, eyebrow, title }: PageHeaderProps) {
  return (
    <Flex
      as="header"
      align={{ base: 'stretch', md: 'flex-end' }}
      direction={{ base: 'column', md: 'row' }}
      gap="4"
      justify="space-between"
      mb={{ base: '6', md: '8' }}
    >
      <Stack gap="1.5" minW="0">
        {eyebrow ? (
          <Text
            color="app.accent"
            fontSize="xs"
            fontWeight="bold"
            letterSpacing="0.08em"
            textTransform="uppercase"
          >
            {eyebrow}
          </Text>
        ) : null}
        <Heading
          as="h1"
          color="app.text"
          fontSize={{ base: '2xl', md: '3xl' }}
          fontWeight="bold"
          letterSpacing="-0.025em"
          lineHeight="shorter"
        >
          {title}
        </Heading>
        {description ? (
          <Text color="app.muted" fontSize={{ base: 'sm', md: 'md' }} maxW="2xl">
            {description}
          </Text>
        ) : null}
      </Stack>
      {actions ? (
        <Box flexShrink="0" width={{ base: 'full', md: 'auto' }}>
          {actions}
        </Box>
      ) : null}
    </Flex>
  );
}
