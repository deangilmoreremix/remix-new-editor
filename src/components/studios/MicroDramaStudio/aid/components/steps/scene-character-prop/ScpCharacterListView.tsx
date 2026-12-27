'use client'

import { flowRowMotionStyle } from '../../../utils/v10Motion'

import { FlowActionIcon } from '../../common/FlowActionIcon'

import { Avatar, Button, Input, Tooltip } from 'antd'
import { AudioOutlined, LoadingOutlined, RightOutlined, UserOutlined } from '@ant-design/icons'
import { ShimmerImage } from '../../common/ShimmerImage'
import { BillingQuoteConfirm } from '../../../../shim/BillingQuoteConfirm'
import { shouldShowAssetImageRegenerateAction } from '../../../utils/assetImageActionMode'
import { getCharacterName, getCharacterPrefix, getFormName } from '../../../../shim/scpRowUtils'
import { iconAutGenerate, iconDownload, iconEmptyFail, iconManual, iconPreview, iconReplace } from './scpIcons'
import { resolveScpFormImageBillingRequest } from '../../../../shim/scpBillingQuote'
import { ScpPendingFormStrip } from './ScpPendingFormStrip'
import type { ScpCtx } from './types'

/** 角色 Tab：待生成形态横条 + 角色卡片（含形态列表 / 配音 / 形态图） */
export function ScpCharacterListView({ ctx }: { ctx: ScpCtx }) {
  const characterForms = ctx.characterForms.value
  const characterFormImages = ctx.characterFormImages.value
  const characterFormGenerationStatus = ctx.characterFormGenerationStatus.value

  return (
    <div className="character-generation-view">
      <ScpPendingFormStrip
        ctx={ctx}
        cards={ctx.pendingCharacterFormCards()}
        keyPrefix="pending-character"
        hint="Create a look for these characters before editing"
        titleIcon={UserOutlined}
      />
      {/* 角色列表（顶栏说明文案在 .scp-topbar-hint） */}
      <div className="character-cards-container">
        {ctx.visibleManualCharactersList().length > 0 ? (
          <div className="character-cards-manual">
            {ctx.visibleManualCharactersList().map((character, rowIndex) => (
              <div
                key={`manual-character-${character.index}`}
                className="character-card-wrapper"
                style={flowRowMotionStyle(rowIndex)}
                data-scp-asset-tab="character"
                data-scp-asset-index={character.index}
                data-scp-asset-id={ctx.characterAssetIds.value[character.index] ?? undefined}
              >
                {/* 头部横条：和卡片同级，占满一行 */}
                <div className="character-card-header-bar">
                  <div className="character-card-title-wrapper">
                    <span className="character-card-title-prefix">
                      {getCharacterPrefix(character.name)}
                    </span>
                    {ctx.editingCharacterIndex.value === character.index ? (
                      <Input
                        value={ctx.editingCharacterName.value}
                        onChange={(e) => ctx.editingCharacterName.set(e.target.value)}
                        size="small"
                        className="character-name-input"
                        onBlur={() => ctx.handleCharacterNameBlur(character.index)}
                        onPressEnter={() => ctx.handleCharacterNameBlur(character.index)}
                        onClick={(e) => e.stopPropagation()}
                      />
                    ) : (
                      <span
                        className="character-card-title-editable"
                        onClick={() => ctx.startEditCharacterName(character.index, character.name)}
                      >
                        {getCharacterName(character.name)}
                      </span>
                    )}
                  </div>
                  <div className="character-card-actions-header">
                    <Button size="small" danger onClick={() => ctx.removeCharacter(character.index)}>
                      Delete character
                    </Button>
                  </div>
                </div>

                {/* 形态列表 */}
                {characterForms[character.index] && characterForms[character.index].length > 0 ? (
                  <div className="character-forms-list">
                    {characterForms[character.index].map((form, formIndex) => (
                      <div key={`form-${character.index}-${formIndex}`} className="character-form-item">
                        <div className="character-form-header">
                          <div className="character-form-title-wrapper">
                            {ctx.editingFormIndex.value === `${character.index}-${formIndex}` ? (
                              <Input
                                value={ctx.editingFormName.value}
                                onChange={(e) => ctx.editingFormName.set(e.target.value)}
                                size="small"
                                className="form-name-input"
                                onBlur={() => ctx.handleFormNameBlur(character.index, formIndex)}
                                onPressEnter={() => ctx.handleFormNameBlur(character.index, formIndex)}
                                onClick={(e) => e.stopPropagation()}
                              />
                            ) : (
                              <span
                                className="character-form-title-editable"
                                onClick={() =>
                                  ctx.startEditFormName(character.index, formIndex, form.name)
                                }
                              >
                                {getFormName(form.name)}
                              </span>
                            )}
                            <div className="character-form-voiceover">
                              <span className="voiceover-label">Voice:</span>
                              <Button
                                type="text"
                                size="small"
                                className="voiceover-btn"
                                onClick={() => ctx.openVoiceTimbrePicker(character.index, formIndex)}
                              >
                                {form.voiceoverId?.startsWith('personal:') && <Avatar size={20}
                                  src={form.voiceoverAvatarUrl} icon={<AudioOutlined />} />}
                                {form.voiceover || 'No voice'}
                                <RightOutlined />
                              </Button>
                            </div>
                          </div>

                          <div className="character-form-actions">
                            <Button
                              size="small"
                              onClick={() =>
                                ctx.handleEditCharacterFormSetting(character.index, formIndex)
                              }
                            >
                              Details
                            </Button>
                          </div>
                        </div>
                        <div className="character-form-content">
                          {characterFormGenerationStatus[`${character.index}-${formIndex}`] ===
                          'generating' ? (
                            <div
                              className="asset-visual-generating-block"
                              role="status"
                              aria-live="polite"
                            >
                              <div
                                className="asset-visual-generating-block__shimmer"
                                aria-hidden="true"
                              />
                              <LoadingOutlined spin className="asset-visual-generating-block__icon flow-generation-spinner" />
                              <p className="asset-visual-generating-block__text">
                                {ctx.characterFormGeneratingLabel(`${character.index}-${formIndex}`)}
                              </p>
                            </div>
                          ) : characterFormGenerationStatus[`${character.index}-${formIndex}`] ===
                            'failed' ? (
                            <div className="scene-card scene-card-failed character-form-generate-failed">
                              <div className="scene-card-failed-content">
                                <div className="scene-card-failed-icon">
                                  <img
                                    src={iconEmptyFail}
                                    alt=""
                                    className="scene-card-failed-icon-image"
                                  />
                                </div>
                                <div className="scene-card-failed-text">Generation failed</div>
                                <BillingQuoteConfirm
                                  disabled={
                                    !ctx.canAutoGenerateCharacterFormImage(character.index, formIndex)
                                  }
                                  title="Make this character image again?"
                                  resolveRequest={() =>
                                    resolveScpFormImageBillingRequest(
                                      ctx,
                                      'character',
                                      character.index,
                                      formIndex
                                    )
                                  }
                                  onConfirm={() =>
                                    ctx.handleAutoGenerateCharacterForm(character.index, formIndex)
                                  }
                                >
                                  <Button
                                    type="primary"
                                    className="scene-card-failed-retry"
                                    disabled={
                                      !ctx.canAutoGenerateCharacterFormImage(
                                        character.index,
                                        formIndex
                                      )
                                    }
                                  >
                                    Regenerate
                                  </Button>
                                </BillingQuoteConfirm>
                              </div>
                            </div>
                          ) : characterFormImages[`${character.index}-${formIndex}`] &&
                            characterFormImages[`${character.index}-${formIndex}`].length > 0 ? (
                            /* 如果有图片，显示图片列表 */
                            <div className="scene-card-list character-form-images-list">
                              {characterFormImages[`${character.index}-${formIndex}`].map(
                                (img: any, imgIdx: number) => (
                                  <div
                                    key={`character-form-${character.index}-${formIndex}-img-${imgIdx}`}
                                    className="scene-card scene-card-auto"
                                  >
                                    <div className="scene-card-header-with-image">
                                      {ctx.editingImageTitleIndex.value ===
                                      `character-form-${character.index}-${formIndex}-${imgIdx}` ? (
                                        <Input
                                          value={ctx.editingImageTitle.value}
                                          onChange={(e) => ctx.editingImageTitle.set(e.target.value)}
                                          size="small"
                                          className="image-title-input"
                                          onBlur={() =>
                                            ctx.handleCharacterFormImageTitleBlur(
                                              character.index,
                                              formIndex,
                                              imgIdx
                                            )
                                          }
                                          onPressEnter={() =>
                                            ctx.handleCharacterFormImageTitleBlur(
                                              character.index,
                                              formIndex,
                                              imgIdx
                                            )
                                          }
                                          onClick={(e) => e.stopPropagation()}
                                        />
                                      ) : (
                                        <span
                                          className="scene-card-title-editable"
                                          onClick={() =>
                                            ctx.startEditCharacterFormImageTitle(
                                              character.index,
                                              formIndex,
                                              imgIdx,
                                              img.title || `Image ${imgIdx + 1}`
                                            )
                                          }
                                        >
                                          {img.title || `Image ${imgIdx + 1}`}
                                        </span>
                                      )}
                                    </div>
                                    <div className="scene-card-image-body">
                                      <ShimmerImage
                                        src={img.url}
                                        imgClass="scene-main-image"
                                        objectFit="contain"
                                        revealDirection="fade"
                                        onClick={() =>
                                          ctx.handleEditCharacterFormImageWithIndex(
                                            character.index,
                                            formIndex,
                                            imgIdx
                                          )
                                        }
                                      />
                                    </div>
                                    <div className="scene-card-image-footer asset-action-footer">
                                      <Button
                                        icon={
                                          <FlowActionIcon src={iconPreview} className="footer-action-icon" />
                                        }
                                        onClick={() =>
                                          ctx.handlePreviewCharacterFormImageByIndex(
                                            character.index,
                                            formIndex,
                                            imgIdx
                                          )
                                        }
                                      >
                                        Preview
                                      </Button>
                                      {shouldShowAssetImageRegenerateAction(
                                        img,
                                        ctx.canAutoGenerateCharacterFormImage(
                                          character.index,
                                          formIndex
                                        )
                                      ) ? (
                                        <BillingQuoteConfirm
                                          title="Make this character image again?"
                                          resolveRequest={() =>
                                            resolveScpFormImageBillingRequest(
                                              ctx,
                                              'character',
                                              character.index,
                                              formIndex
                                            )
                                          }
                                          onConfirm={() =>
                                            ctx.handleCharacterFormImageMiddleActionByIndex(
                                              character.index,
                                              formIndex,
                                              imgIdx
                                            )
                                          }
                                        >
                                          <Button
                                            icon={
                                              <FlowActionIcon
                                                src={iconAutGenerate}
                                                className="footer-action-icon"
                                              />
                                            }
                                          >
                                            Regenerate
                                          </Button>
                                        </BillingQuoteConfirm>
                                      ) : (
                                        <Button
                                          icon={
                                            <FlowActionIcon
                                              src={iconReplace}
                                              className="footer-action-icon"
                                            />
                                          }
                                          onClick={() =>
                                            ctx.handleCharacterFormImageMiddleActionByIndex(
                                              character.index,
                                              formIndex,
                                              imgIdx
                                            )
                                          }
                                        >
                                          Replace
                                        </Button>
                                      )}
                                      <Button
                                        icon={
                                          <FlowActionIcon src={iconDownload} className="footer-action-icon" />
                                        }
                                        onClick={() =>
                                          ctx.handleDownloadCharacterFormImageByIndex(
                                            character.index,
                                            formIndex,
                                            imgIdx
                                          )
                                        }
                                      >
                                        Download
                                      </Button>
                                    </div>
                                  </div>
                                )
                              )}
                            </div>
                          ) : (
                            /* 没有图片时显示按钮 */
                            <div className="character-form-card manual-generate-card">
                              <div className="asset-generate-card__actions">
                                <BillingQuoteConfirm
                                  disabled={
                                    !ctx.canAutoGenerateCharacterFormImage(character.index, formIndex) ||
                                    characterFormGenerationStatus[`${character.index}-${formIndex}`] ===
                                      'generating'
                                  }
                                  title="Make this character image?"
                                  resolveRequest={() =>
                                    resolveScpFormImageBillingRequest(
                                      ctx,
                                      'character',
                                      character.index,
                                      formIndex
                                    )
                                  }
                                  onConfirm={() =>
                                    ctx.handleAutoGenerateCharacterForm(character.index, formIndex)
                                  }
                                >
                                  <Button
                                    className="asset-generate-card__action"
                                    disabled={
                                      !ctx.canAutoGenerateCharacterFormImage(
                                        character.index,
                                        formIndex
                                      ) ||
                                      characterFormGenerationStatus[
                                        `${character.index}-${formIndex}`
                                      ] === 'generating'
                                    }
                                  >
                                    <FlowActionIcon
                                      src={iconAutGenerate}
                                      className="asset-generate-card__action-icon"
                                      aria-hidden="true"
                                    />
                                    Generate
                                  </Button>
                                </BillingQuoteConfirm>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  )
}
