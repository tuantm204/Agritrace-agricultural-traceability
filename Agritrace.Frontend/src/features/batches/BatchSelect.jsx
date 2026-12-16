import { useEffect, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Select } from 'antd'
import { batchesApi } from './api'

const label = (b) => `${b.batchCode}${b.productName ? ` · ${b.productName}` : ''}`

export default function BatchSelect({ value, onChange, pageSize = 20, ...rest }) {
  const [input, setInput] = useState('')
  const [term, setTerm] = useState('')

  useEffect(() => {
    const t = setTimeout(() => setTerm(input.trim()), 300)
    return () => clearTimeout(t)
  }, [input])

  const listQuery = useQuery({
    queryKey: ['batches', 'lookup', term, pageSize],
    queryFn: () => batchesApi.list({ batchCode: term || undefined, page: 1, pageSize }),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
  const items = listQuery.data?.items ?? []
  const inList = value == null || items.some((b) => b.batchId === value)

  const selectedQuery = useQuery({
    queryKey: ['batches', value],
    queryFn: () => batchesApi.getById(value),
    enabled: !inList,
    staleTime: 60_000,
  })

  const options = items.map((b) => ({ value: b.batchId, label: label(b) }))
  if (!inList) options.unshift({ value, label: selectedQuery.data ? label(selectedQuery.data) : `#${value}` })

  return (
    <Select
      showSearch
      filterOption={false}
      value={value}
      options={options}
      loading={listQuery.isFetching}
      notFoundContent={listQuery.isFetching ? 'Đang tải...' : 'Không tìm thấy lô hàng'}
      onSearch={setInput}
      onChange={(v) => {
        setInput('')
        onChange?.(v)
      }}
      {...rest}
    />
  )
}
