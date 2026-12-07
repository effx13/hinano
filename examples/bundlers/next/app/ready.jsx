'use client'

import { useEffect } from 'react'

export function Ready() {
  useEffect(() => {
    console.log('noah-fixture next ready')
    fetch(location.href).then((response) => console.log('noah-fixture fetch', response.status))
  }, [])
  return <p>ready</p>
}
