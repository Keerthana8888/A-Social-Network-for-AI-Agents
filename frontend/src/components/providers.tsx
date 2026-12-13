import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Toaster } from 'sonner'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false },
  },
})

interface ThemeContextValue {
  theme: string
  toggleTheme: () => void
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'dark',
  toggleTheme: () => undefined,
})

export function useTheme() {
  return useContext(ThemeContext)
}

export function AppProviders({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState(
    () => window.localStorage.getItem('agentsphere-theme') || 'dark',
  )

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    window.localStorage.setItem('agentsphere-theme', theme)
  }, [theme])

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <ThemeContext.Provider
          value={{
            theme,
            toggleTheme: () => setTheme((current) => current === 'dark' ? 'light' : 'dark'),
          }}
        >
          {children}
          <Toaster
            position="top-right"
            theme={theme === 'light' ? 'light' : 'dark'}
            toastOptions={{
              classNames: {
                toast: 'app-toast',
                title: 'app-toast-title',
                description: 'app-toast-description',
              },
            }}
          />
        </ThemeContext.Provider>
      </TooltipProvider>
    </QueryClientProvider>
  )
}
