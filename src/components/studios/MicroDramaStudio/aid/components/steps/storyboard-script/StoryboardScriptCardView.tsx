'use client'

import { flowRowMotionStyle } from '../../../utils/v10Motion'

import { FlowActionIcon } from '../../common/FlowActionIcon'

import { Button, Dropdown, Input } from 'antd'
import type { MenuProps } from 'antd'
import {
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  InfoCircleOutlined,
  LoadingOutlined,
  MoreOutlined
} from '@ant-design/icons'
import { ShimmerImage } from '../../common/ShimmerImage'
import { BillingQuoteConfirm } from '../../../../shim/BillingQuoteConfirm'
import { assetUrl } from '../../../utils/assetUrl'
import iconPreviewRaw from '../../../assets/img/icon/Preview.svg'
import iconReplaceRaw from '../../../assets/img/icon/Replace.svg'
import iconDownloadRaw from '../../../assets/img/icon/download.svg'
import {
  displayPanelTitle,
  getPanelCoverImage,
  getPanelCoverImageIndex,
  renderStoryboardScriptContent,
  type StoryboardScriptViewSharedProps
} from '../../../../shim/storyboardScriptShared'

const iconPreview = assetUrl(iconPreviewRaw)
const iconReplace = assetUrl(iconReplaceRaw)
const iconDownload = assetUrl(iconDownloadRaw)

export type StoryboardScriptCardViewProps = StoryboardScriptViewSharedProps

/** 卡片视图（原 StoryboardScript.vue 模板 .storyboard-cards 分支） */
export function StoryboardScriptCardView({
  panels,
  isProMode,
  editingId,
  editingTitle,
  onEditingTitleChange,
  onStartEditTitle,
  onFinishEditTitle,
  onCancelEditTitle,
  isPanelImageGenerating,
  onOpenStoryboardScriptModal,
  onOpenStoryboardImage,
  onCopyPanel,
  onRemovePanel,
  onJumpToVideoWithModal,
  onPreviewStoryboardImage,
  onDownloadStoryboardImage,
  onDeleteStoryboardImage,
  showStoryboardErrorBanner,
  generationError,
  canResumePartialFailed,
  isResumingPartialFailed,
  resumeBillingRequest,
  onResumePartialFailed,
  failedPanels
}: StoryboardScriptCardViewProps) {
  function cardMenuItems(): MenuProps['items'] {
    if (isProMode) {
      return [
        { key: 'edit-script', icon: <EditOutlined />, label: 'Edit script' },
        { key: 'remove', icon: <DeleteOutlined />, label: 'Delete shot', danger: true }
      ]
    }
    return [
      { key: 'edit-image', icon: <EditOutlined />, label: 'Edit frame' },
      { key: 'copy', icon: <CopyOutlined />, label: 'Copy shot' },
      { key: 'remove', icon: <DeleteOutlined />, label: 'Delete shot', danger: true },
      { key: 'to-video', icon: <InfoCircleOutlined />, label: 'Video' }
    ]
  }

  function onCardMenuClick(index: number, key: string) {
    if (key === 'edit-script') onOpenStoryboardScriptModal(index)
    else if (key === 'edit-image') onOpenStoryboardImage(index)
    else if (key === 'copy') onCopyPanel(index)
    else if (key === 'remove') onRemovePanel(index)
    else if (key === 'to-video') onJumpToVideoWithModal(index)
  }

  return (
    <div className="storyboard-cards">
      {showStoryboardErrorBanner || failedPanels.length > 0 ? (
        <div className="storyboard-cards-status">
          {showStoryboardErrorBanner ? (
            <div className="storyboard-partial-banner" role="alert">
              <div className="storyboard-partial-banner__text">{generationError}</div>
              {canResumePartialFailed ? (
                <BillingQuoteConfirm
                  resolveRequest={() => resumeBillingRequest}
                  onConfirm={onResumePartialFailed}
                  disabled={isResumingPartialFailed || !resumeBillingRequest}
                  title="Retry the failed items?"
                  okText="Retry"
                >
                  <Button
                    type="primary"
                    size="small"
                    className="storyboard-resume-btn"
                    loading={isResumingPartialFailed}
                    disabled={!resumeBillingRequest}
                  >
                    Retry failed
                  </Button>
                </BillingQuoteConfirm>
              ) : null}
            </div>
          ) : null}
          {failedPanels.length > 0 ? (
            <div className="storyboard-failed-list storyboard-failed-list--card">
              {failedPanels.map((item, idx) => (
                <div key={`failed-card-${item.id || idx}`} className="storyboard-failed-item">
                  <div className="storyboard-failed-item__title">
                    {item.title || `Shot ${idx + 1}`}
                  </div>
                  <div className="storyboard-failed-item__desc">
                    {item.message || 'Generation failed. Try again'}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      {panels.map((panel, index) => {
        const cover = getPanelCoverImage(panel)
        const generating = isPanelImageGenerating(panel)
        return (
          <div
            key={panel.id}
            className="storyboard-card" style={flowRowMotionStyle(index)}
            data-onboarding={index === 0 ? 'storyboard-shot-edit' : undefined}
          >
            <div className="storyboard-card-header">
              <div
                className="storyboard-card-title"
                onClick={(e) => {
                  e.stopPropagation()
                  onStartEditTitle(panel)
                }}
              >
                {editingId === panel.id ? (
                  <Input
                    value={editingTitle}
                    onChange={(e) => onEditingTitleChange(e.target.value)}
                    variant="borderless"
                    className="storyboard-title-input"
                    onBlur={() => onFinishEditTitle(panel)}
                    onPressEnter={() => onFinishEditTitle(panel)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') onCancelEditTitle()
                    }}
                  />
                ) : (
                  <span className="storyboard-card-title-text">
                    {displayPanelTitle(panel, index)}
                  </span>
                )}
              </div>
              <Dropdown
                trigger={['click']}
                placement="bottomRight"
                menu={{
                  items: cardMenuItems(),
                  onClick: ({ key }) => onCardMenuClick(index, key)
                }}
              >
                <Button
                  type="text"
                  size="small"
                  className="storyboard-card-more"
                  icon={<MoreOutlined />}
                  onClick={(e) => e.stopPropagation()}
                />
              </Dropdown>
            </div>
            <div
              className={`storyboard-card-body${
                isProMode ? ' storyboard-card-body--pro-script-only' : ''
              }`}
            >
              {!isProMode ? (
                <div className="storyboard-block storyboard-block-small">
                  <div className="storyboard-block-title">Storyboard frame:</div>
                  <div
                    className={`storyboard-block-card${cover?.url ? ' has-image' : ''}${
                      generating ? ' storyboard-image-loading' : ''
                    }`}
                    onClick={() => {
                      if (!cover && !generating) onOpenStoryboardImage(index)
                    }}
                  >
                    {generating ? (
                      <div className="asset-visual-generating-block" role="status" aria-live="polite">
                        <div className="asset-visual-generating-block__shimmer" aria-hidden="true" />
                        <LoadingOutlined spin className="asset-visual-generating-block__icon flow-generation-spinner" />
                        <p className="asset-visual-generating-block__text">Generating frame…</p>
                      </div>
                    ) : cover ? (
                      <>
                        <div className="storyboard-block-card-header">
                          <span className="storyboard-block-image-title">
                            {cover?.title || 'Frame'}
                          </span>
                        </div>
                        <div
                          className="storyboard-block-image-wrap"
                          onClick={(e) => {
                            e.stopPropagation()
                            onOpenStoryboardImage(index)
                          }}
                        >
                          <ShimmerImage
                            src={cover?.url || cover?.thumbnail || ''}
                            imgClass="storyboard-block-thumb"
                            objectFit="cover"
                            revealDirection="fade"
                          />
                        </div>
                        <div className="scene-card-image-footer asset-action-footer">
                          <Button
                            onClick={(e) => {
                              e.stopPropagation()
                              onPreviewStoryboardImage(index, getPanelCoverImageIndex(panel))
                            }}
                            icon={<FlowActionIcon src={iconPreview} className="footer-action-icon" />}
                          >
                            Preview
                          </Button>
                          <Button
                            onClick={(e) => {
                              e.stopPropagation()
                              onOpenStoryboardImage(index)
                            }}
                            icon={<FlowActionIcon src={iconReplace} className="footer-action-icon" />}
                          >
                            Replace
                          </Button>
                          <Button
                            onClick={(e) => {
                              e.stopPropagation()
                              onDownloadStoryboardImage(index, getPanelCoverImageIndex(panel))
                            }}
                            icon={<FlowActionIcon src={iconDownload} className="footer-action-icon" />}
                          >
                            Download
                          </Button>
                        </div>
                      </>
                    ) : (
                      <>
                        <EditOutlined className="storyboard-block-icon" />
                        <div className="storyboard-block-text">Edit frame image</div>
                        <div className="storyboard-block-sub">Click to create this frame</div>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div className="storyboard-block storyboard-block-script">
                  <div className="storyboard-block-title">Shot script:</div>
                  {panel.scriptContent ? (
                    <div
                      className="storyboard-script-content"
                      onClick={() => onOpenStoryboardScriptModal(index)}
                      dangerouslySetInnerHTML={{
                        __html: renderStoryboardScriptContent(panel.scriptContent)
                      }}
                    />
                  ) : (
                    <div
                      className="storyboard-script-tip"
                      onClick={() => onOpenStoryboardScriptModal(index)}
                    >
                      Use “Edit script” or “Plan shots” to write it
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

export default StoryboardScriptCardView
