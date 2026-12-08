import { createContext, useContext } from 'solid-js'
import type { Kernel } from '../kernel/kernel'

export const KernelContext = createContext<Kernel>()

export function useKernel(): Kernel {
  const kernel = useContext(KernelContext)
  if (!kernel) throw new Error('hinano: missing KernelContext')
  return kernel
}
