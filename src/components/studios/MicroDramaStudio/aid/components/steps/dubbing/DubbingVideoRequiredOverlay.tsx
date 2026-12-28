'use client'

import { useId } from 'react'
import { VideoCameraOutlined } from '@ant-design/icons'
import { Button } from 'antd'

export function DubbingVideoRequiredOverlay({
  variant,
  visible,
  onNavigate
}: {
  variant: 'card' | 'list'
  visible: boolean
  onNavigate: () => void
}) {
  const descriptionId = useId()

  return (
    <div
      className={`dubbing-body-mask dubbing-body-mask--${variant}${visible ? ' dubbing-body-mask--visible' : ''}`}
      onClick={(event) => {
        event.stopPropagation()
        onNavigate()
      }}
    >
      <div className="dubbing-mask-content">
        <Button
          type="primary"
          className={`dubbing-mask-btn${variant === 'list' ? ' dubbing-mask-btn--list' : ''}`}
          icon={variant === 'card' ? <VideoCameraOutlined /> : undefined}
          aria-describedby={descriptionId}
        >
          Go to Video
        </Button>
        <p id={descriptionId} className="dubbing-mask-tip">
          Add a shot video first to lip sync
        </p>
      </div>
    </div>
  )
}
