'use client'

import { useEffect } from 'react'

export function Ready() {
  useEffect(() => {
    console.log('hinano-fixture next ready')
    fetch(location.href).then((response) => console.log('hinano-fixture fetch', response.status))
  }, [])
  return <p>ready</p>
}
