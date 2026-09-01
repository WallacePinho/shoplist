import { Box, Flex, HStack, IconButton, Link as ChakraLink, Stack, Text } from '@chakra-ui/react';
import { Plus, ShoppingBasket } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link as RouterLink, Outlet, useLocation } from 'react-router-dom';

import { SyncStatus } from '@/features/sync';

import { desktopNavigation, mobileNavigation, type AppNavigationItem } from './navigation';

export type AppShellProps = {
  /** Useful for isolated stories/tests; route layouts normally render the Outlet. */
  children?: ReactNode;
};

function itemIsActive(item: AppNavigationItem, pathname: string, search: string): boolean {
  const itemPath = item.to.split('?')[0];

  if (item.match === 'shared-lists') {
    return pathname === '/app/lists' && new URLSearchParams(search).get('scope') === 'shared';
  }

  if (item.match === 'path' && itemPath === '/app/lists') {
    return (
      pathname.startsWith('/app/lists') &&
      pathname !== '/app/lists/new' &&
      new URLSearchParams(search).get('scope') !== 'shared'
    );
  }

  return pathname === itemPath || pathname.startsWith(`${itemPath}/`);
}

function DesktopNavigationLink({ item }: { item: AppNavigationItem }) {
  const { pathname, search } = useLocation();
  const active = itemIsActive(item, pathname, search);
  const NavigationIcon = item.icon;

  return (
    <ChakraLink
      asChild
      borderRadius="control"
      color={active ? 'app.accent' : 'app.muted'}
      fontWeight={active ? 'semibold' : 'medium'}
      px="3"
      py="2.5"
      textDecoration="none"
      transition="background 120ms ease, color 120ms ease"
      _hover={{ bg: 'app.subtle', color: 'app.text', textDecoration: 'none' }}
      _focusVisible={{ outline: '2px solid', outlineColor: 'app.focusRing' }}
      {...(active ? { bg: 'app.accentSubtle' } : {})}
    >
      <RouterLink to={item.to} aria-current={active ? 'page' : undefined}>
        <HStack gap="3">
          <NavigationIcon aria-hidden="true" size={20} strokeWidth={2} />
          <Text as="span" fontSize="sm">
            {item.label}
          </Text>
        </HStack>
      </RouterLink>
    </ChakraLink>
  );
}

function DesktopSidebar() {
  return (
    <Flex
      as="aside"
      aria-label="Navegação principal"
      bg="app.surface"
      borderColor="app.border"
      borderRightWidth="1px"
      bottom="0"
      display={{ base: 'none', lg: 'flex' }}
      direction="column"
      left="0"
      position="fixed"
      top="0"
      width="17rem"
      zIndex="docked"
    >
      <ChakraLink
        asChild
        color="app.text"
        mx="4"
        mt="5"
        borderRadius="control"
        textDecoration="none"
        _hover={{ textDecoration: 'none' }}
        _focusVisible={{ outline: '2px solid', outlineColor: 'app.focusRing' }}
      >
        <RouterLink to="/app/lists" aria-label="Junto Lista, ir para minhas listas">
          <HStack gap="3" px="2" py="2">
            <Flex
              align="center"
              bg="app.accent"
              borderRadius="control"
              color="app.accentContrast"
              height="10"
              justify="center"
              width="10"
            >
              <ShoppingBasket aria-hidden="true" size={22} strokeWidth={2.25} />
            </Flex>
            <Box>
              <Text fontSize="lg" fontWeight="bold" letterSpacing="-0.02em">
                Junto Lista
              </Text>
              <Text color="app.muted" fontSize="xs">
                Suas listas, do seu jeito
              </Text>
            </Box>
          </HStack>
        </RouterLink>
      </ChakraLink>

      <Stack as="nav" aria-label="Seções do aplicativo" gap="1" mt="7" px="4">
        {desktopNavigation.slice(0, 5).map((item) => (
          <DesktopNavigationLink item={item} key={item.to} />
        ))}
      </Stack>

      <Box px="4" py="5">
        <ChakraLink
          asChild
          bg="app.accent"
          borderRadius="control"
          color="app.accentContrast"
          display="flex"
          fontSize="sm"
          fontWeight="semibold"
          justifyContent="center"
          px="4"
          py="2.5"
          textDecoration="none"
          transition="background 120ms ease"
          _hover={{ bg: 'app.accentHover', textDecoration: 'none' }}
          _focusVisible={{ outline: '2px solid', outlineColor: 'app.focusRing' }}
        >
          <RouterLink to="/app/lists/new">
            <HStack gap="2">
              <Plus aria-hidden="true" size={18} />
              <Text as="span">Nova lista</Text>
            </HStack>
          </RouterLink>
        </ChakraLink>
      </Box>

      <Box mt="auto" px="6" py="2">
        <SyncStatus />
      </Box>

      <Stack
        as="nav"
        aria-label="Conta e dados"
        borderColor="app.border"
        borderTopWidth="1px"
        gap="1"
        px="4"
        py="4"
      >
        {desktopNavigation.slice(5).map((item) => (
          <DesktopNavigationLink item={item} key={item.to} />
        ))}
      </Stack>
    </Flex>
  );
}

function MobileHeader() {
  return (
    <Flex
      as="header"
      align="center"
      bg="app.surface"
      borderBottomColor="app.border"
      borderBottomWidth="1px"
      display={{ base: 'flex', lg: 'none' }}
      minH="calc(4rem + env(safe-area-inset-top))"
      justify="space-between"
      px="4"
      pt="env(safe-area-inset-top)"
      position="sticky"
      top="0"
      zIndex="sticky"
    >
      <ChakraLink
        asChild
        color="app.text"
        borderRadius="control"
        textDecoration="none"
        _hover={{ textDecoration: 'none' }}
        _focusVisible={{ outline: '2px solid', outlineColor: 'app.focusRing' }}
      >
        <RouterLink to="/app/lists" aria-label="Junto Lista, ir para minhas listas">
          <HStack gap="2.5">
            <Flex
              align="center"
              bg="app.accent"
              borderRadius="control"
              color="app.accentContrast"
              height="9"
              justify="center"
              width="9"
            >
              <ShoppingBasket aria-hidden="true" size={20} />
            </Flex>
            <Text fontSize="lg" fontWeight="bold" letterSpacing="-0.02em">
              Junto Lista
            </Text>
          </HStack>
        </RouterLink>
      </ChakraLink>

      <HStack gap="2">
        <SyncStatus compact />
        <IconButton asChild aria-label="Criar nova lista" colorPalette="teal" size="sm">
          <RouterLink to="/app/lists/new">
            <Plus aria-hidden="true" />
          </RouterLink>
        </IconButton>
      </HStack>
    </Flex>
  );
}

function MobileBottomNavigation() {
  const { pathname, search } = useLocation();

  return (
    <Flex
      as="nav"
      aria-label="Navegação principal"
      align="stretch"
      bg="app.surface"
      borderColor="app.border"
      borderTopWidth="1px"
      bottom="0"
      display={{ base: 'flex', lg: 'none' }}
      justify="space-around"
      left="0"
      pb="env(safe-area-inset-bottom)"
      position="fixed"
      right="0"
      zIndex="sticky"
    >
      {mobileNavigation.map((item) => {
        const active = itemIsActive(item, pathname, search);
        const NavigationIcon = item.icon;

        return (
          <ChakraLink
            asChild
            color={active ? 'app.accent' : 'app.muted'}
            flex="1"
            minW="0"
            textDecoration="none"
            _hover={{ color: 'app.text', textDecoration: 'none' }}
            _focusVisible={{ outline: '2px solid', outlineColor: 'app.focusRing' }}
            key={item.to}
          >
            <RouterLink to={item.to} aria-current={active ? 'page' : undefined}>
              <Stack align="center" gap="0.5" justify="center" minH="4.25rem" px="1" py="1.5">
                <Flex
                  align="center"
                  bg={item.emphasized ? 'app.accent' : active ? 'app.accentSubtle' : 'transparent'}
                  borderRadius="full"
                  color={item.emphasized ? 'app.accentContrast' : 'inherit'}
                  height={item.emphasized ? '11' : '8'}
                  justify="center"
                  mt={item.emphasized ? '-5' : '0'}
                  shadow={item.emphasized ? 'floating' : 'none'}
                  width={item.emphasized ? '11' : '12'}
                >
                  <NavigationIcon aria-hidden="true" size={item.emphasized ? 23 : 21} />
                </Flex>
                <Text
                  as="span"
                  fontSize="2xs"
                  fontWeight={active || item.emphasized ? 'semibold' : 'medium'}
                  lineHeight="shorter"
                  overflow="hidden"
                  textOverflow="ellipsis"
                  whiteSpace="nowrap"
                  width="full"
                  textAlign="center"
                >
                  {item.shortLabel ?? item.label}
                </Text>
              </Stack>
            </RouterLink>
          </ChakraLink>
        );
      })}
    </Flex>
  );
}

export function AppShell({ children }: AppShellProps) {
  return (
    <Box bg="app.canvas" minH="100dvh">
      <ChakraLink
        bg="app.accent"
        borderRadius="control"
        color="app.accentContrast"
        fontWeight="semibold"
        href="#main-content"
        left="4"
        px="4"
        py="2"
        position="fixed"
        top="2"
        transform="translateY(-150%)"
        transition="transform 120ms ease"
        zIndex="max"
        _focusVisible={{ transform: 'translateY(0)', outline: '2px solid white' }}
      >
        Pular para o conteúdo
      </ChakraLink>

      <DesktopSidebar />
      <MobileHeader />

      <Box
        as="main"
        id="main-content"
        minW="0"
        ml={{ base: '0', lg: '17rem' }}
        pb={{ base: 'calc(5.5rem + env(safe-area-inset-bottom))', lg: '8' }}
        px={{ base: '4', md: '6', xl: '8' }}
        py={{ base: '5', md: '7', lg: '8' }}
        tabIndex={-1}
      >
        <Box maxW="80rem" mx="auto" width="full">
          {children ?? <Outlet />}
        </Box>
      </Box>

      <MobileBottomNavigation />
    </Box>
  );
}
