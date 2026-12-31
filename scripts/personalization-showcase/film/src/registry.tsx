import React from 'react';
import { Basic3DScene } from './cards/camera/basic-3d-scene/Basic3DScene';
import { CrashImpactReal } from './cards/camera/crash-zoom-punch/CrashImpactReal';
import { CrashZoomReal } from './cards/camera/crash-zoom-punch/CrashZoomReal';
import { CursorFlyover } from './cards/camera/cursor-flyover/CursorFlyover';
import { DollyZoomReal } from './cards/camera/depth-layer-moves/DollyZoomReal';
import { MultiplaneReal } from './cards/camera/depth-layer-moves/MultiplaneReal';
import { GrazeFaceTour } from './cards/camera/graze-face-tour/GrazeFaceTour';
import { OverheadTabletopDrop } from './cards/camera/overhead-camera-moves/OverheadTabletopDrop';
import { TiltReveal } from './cards/camera/overhead-camera-moves/TiltReveal';
import { DroneDiveLanding } from './cards/camera/space-camera-moves/DroneDiveLanding';
import { ExplodedView } from './cards/camera/space-camera-moves/ExplodedView';
import { SteepTiltGlide } from './cards/camera/steep-tilt-glide/SteepTiltGlide';
import { BulletTimeFreezeOrbit } from './cards/camera/tension-camera-moves/BulletTimeFreezeOrbit';
import { DutchRollToLevel } from './cards/camera/tension-camera-moves/DutchRollToLevel';
import { PullBackIsolation } from './cards/camera/tension-camera-moves/PullBackIsolation';
import { SlowPushIn } from './cards/camera/tension-camera-moves/SlowPushIn';
import { Terminal3D } from './cards/camera/terminal-3d/Terminal3D';
import { AvatarGridRadialBuildColorize } from './cards/data/avatar-grid-radial-build-colorize/AvatarGridRadialBuildColorize';
import { BeforeAfterSliderScrub } from './cards/data/before-after-slider-scrub/BeforeAfterSliderScrub';
import { AxisRescaleShockV2 } from './cards/data/chart-live-moves/AxisRescaleShockV2';
import { OscilloscopeStreamV2 } from './cards/data/chart-live-moves/OscilloscopeStreamV2';
import { UnitDotSwarmRegroupV2 } from './cards/data/chart-live-moves/UnitDotSwarmRegroupV2';
import { CounterConfetti } from './cards/data/counter-confetti/CounterConfetti';
import { CycleGlassNodeMorph } from './cards/data/cycle-glass-node-morph/CycleGlassNodeMorph';
import { NeedleSweepSelftest } from './cards/data/gauge-readout-moves/NeedleSweepSelftest';
import { TapeScrollFixedPointer } from './cards/data/gauge-readout-moves/TapeScrollFixedPointer';
import { HatchDepth } from './cards/data/hatch-depth/HatchDepth';
import { OdometerDigitRoll } from './cards/data/odometer-digit-roll/OdometerDigitRoll';
import { ConfettiCrossfire } from './cards/data/particle-celebrate-hits/ConfettiCrossfire';
import { CounterTickSparks } from './cards/data/particle-celebrate-hits/CounterTickSparks';
import { ParticleSandFill } from './cards/data/particle-sand-fill/ParticleSandFill';
import { RingDiagramAnnotationReveal } from './cards/data/ring-diagram-annotation-reveal/RingDiagramAnnotationReveal';
import { BrakeReticleLock } from './cards/data/scroll-brake-moves/BrakeReticleLock';
import { ChangelogScrollBrake } from './cards/data/scroll-brake-moves/ChangelogScrollBrake';
import { TimelineTravel } from './cards/data/timeline-travel/TimelineTravel';
import { AssembleThenTypeFlyin } from './cards/effects/assemble-then-type-flyin/AssembleThenTypeFlyin';
import { AuroraBloomBgFlip } from './cards/effects/aurora-bloom-bg-flip/AuroraBloomBgFlip';
import { BrandFrameSnap } from './cards/effects/brand-frame-snap/BrandFrameSnap';
import { DashboardGlowHighlightPill } from './cards/effects/dashboard-glow-highlight-pill/DashboardGlowHighlightPill';
import { LineUnfoldPanel } from './cards/effects/fui-hud-moves/LineUnfoldPanel';
import { ReticleLockOn } from './cards/effects/fui-hud-moves/ReticleLockOn';
import { FlylineArc } from './cards/effects/glow-flyline-moves/FlylineArc';
import { GlowOrbAmbient } from './cards/effects/glow-flyline-moves/GlowOrbAmbient';
import { OrbFlylineRelay } from './cards/effects/glow-flyline-moves/OrbFlylineRelay';
import { AttentionBounce } from './cards/effects/icon-performance-moves/AttentionBounce';
import { PopBurstConfirm } from './cards/effects/icon-performance-moves/PopBurstConfirm';
import { AnimeImpact } from './cards/effects/impact-feedback/AnimeImpact';
import { HitCounter } from './cards/effects/impact-feedback/HitCounter';
import { HalationBloom } from './cards/effects/light-play-moves/HalationBloom';
import { SheenSweepRetry } from './cards/effects/light-play-moves/SheenSweepRetry';
import { SpotlightSweepReveal } from './cards/effects/light-play-moves/SpotlightSweepReveal';
import { LineBoil } from './cards/effects/line-boil/LineBoil';
import { RadialRipplePhoneChips } from './cards/effects/radial-ripple-phone-chips/RadialRipplePhoneChips';
import { RisoBeatPump } from './cards/effects/riso-print-hits/RisoBeatPump';
import { RisoMisregistrationHit } from './cards/effects/riso-print-hits/RisoMisregistrationHit';
import { ScanBracketSweep } from './cards/effects/scan-bracket-sweep/ScanBracketSweep';
import { ScanlineAnnotateFocus } from './cards/effects/scanline-annotate-focus/ScanlineAnnotateFocus';
import { ScanlineAssembleFlyin } from './cards/effects/scanline-assemble-flyin/ScanlineAssembleFlyin';
import { ImpactBurstKit } from './cards/effects/slam-entrance-moves/ImpactBurstKit';
import { KanadaPerspectiveSnap } from './cards/effects/slam-entrance-moves/KanadaPerspectiveSnap';
import { ScoreSlam } from './cards/effects/slam-entrance-moves/ScoreSlam';
import { CornerSpotlightReveal } from './cards/effects/spotlight-sweep-moves/CornerSpotlightReveal';
import { GlowWakeSleepPanel } from './cards/effects/spotlight-sweep-moves/GlowWakeSleepPanel';
import { SlideSpotlightPan } from './cards/effects/spotlight-sweep-moves/SlideSpotlightPan';
import { StreamResponse } from './cards/interaction/ai-stream-response/StreamResponse';
import { AutolayoutGapDial } from './cards/interaction/autolayout-gap-dial/AutolayoutGapDial';
import { DiagramCascadeBuild } from './cards/interaction/canvas-materialize-moves/DiagramCascadeBuild';
import { PanelToCanvasMaterialize } from './cards/interaction/canvas-materialize-moves/PanelToCanvasMaterialize';
import { ChipGridSingleSelectBlackout } from './cards/interaction/chip-grid-single-select-blackout/ChipGridSingleSelectBlackout';
import { ChipLiftToUserPill } from './cards/interaction/chip-lift-to-user-pill/ChipLiftToUserPill';
import { CursorCastEnsemble } from './cards/interaction/collab-cursor-moves/CursorCastEnsemble';
import { CursorDialogueDuet } from './cards/interaction/collab-cursor-moves/CursorDialogueDuet';
import { CommandPaletteSummon } from './cards/interaction/command-palette-summon/CommandPaletteSummon';
import { GlassPillDictationTyping } from './cards/interaction/glass-pill-dictation-typing/GlassPillDictationTyping';
import { HashtagToPillMaterialize } from './cards/interaction/hashtag-to-pill-materialize/HashtagToPillMaterialize';
import { CursorPerformancePunchIn } from './cards/interaction/input-trigger-moves/CursorPerformancePunchIn';
import { KeycapSmashCut } from './cards/interaction/input-trigger-moves/KeycapSmashCut';
import { PickerCarouselFeatureCycle } from './cards/interaction/picker-carousel-feature-cycle/PickerCarouselFeatureCycle';
import { SegmentedThumbHero } from './cards/interaction/segmented-thumb-hero/SegmentedThumbHero';
import { PaletteThemeRipple } from './cards/interaction/theme-switch-moves/PaletteThemeRipple';
import { ThemeSweepToggle } from './cards/interaction/theme-switch-moves/ThemeSweepToggle';
import { TypeAndFilter } from './cards/interaction/type-and-filter/TypeAndFilter';
import { VoiceWaveformLive } from './cards/interaction/voice-waveform-live/VoiceWaveformLive';
import { CraneRiseReveal } from './cards/opening/crane-rise-reveal/CraneRiseReveal';
import { DatavizLandscapeOpen } from './cards/opening/dataviz-landscape-open/DatavizLandscapeOpen';
import { Fracture } from './cards/opening/fracture/Fracture';
import { IconFieldColorize } from './cards/opening/icon-field-colorize/IconFieldColorize';
import { LetterspaceMaterialize } from './cards/opening/letterspace-materialize/LetterspaceMaterialize';
import { MagicianCardFlourish } from './cards/opening/magician-card-flourish/MagicianCardFlourish';
import { OrbitRingTitleOpen } from './cards/opening/orbit-ring-title-open/OrbitRingTitleOpen';
import { SpotlightHeroCard } from './cards/opening/spotlight-hero-card/SpotlightHeroCard';
import { StrokeSegmentBuild } from './cards/opening/stroke-segment-build/StrokeSegmentBuild';
import { TextAsMask } from './cards/opening/text-as-mask/TextAsMask';
import { LogoStingButton } from './cards/outro/edit-hook-moves/LogoStingButton';
import { GrainDissolve } from './cards/outro/grain-dissolve/GrainDissolve';
import { LogoShrinkWordmarkLockup } from './cards/outro/logo-shrink-wordmark-lockup/LogoShrinkWordmarkLockup';
import { NeonTripleMarquee } from './cards/outro/neon-triple-marquee/NeonTripleMarquee';
import { OutroGroupPhotoLaunch } from './cards/outro/outro-group-photo-launch/OutroGroupPhotoLaunch';
import { UiStripAwayOutro } from './cards/outro/ui-strip-away-outro/UiStripAwayOutro';
import { IconFlipBloomLogo } from './cards/outro/ui-to-brand-morph/IconFlipBloomLogo';
import { InputMorphsIntoLogo } from './cards/outro/ui-to-brand-morph/InputMorphsIntoLogo';
import { BeatCutAccelerando } from './cards/rhythm/beat-cut-moves/BeatCutAccelerando';
import { PaparazziFlash } from './cards/rhythm/beat-cut-moves/PaparazziFlash';
import { BeatStepListThemeCycle } from './cards/rhythm/beat-step-list-theme-cycle/BeatStepListThemeCycle';
import { DominoCascade } from './cards/rhythm/montage-rhythm-moves/DominoCascade';
import { DropBlackoutSlam } from './cards/rhythm/montage-rhythm-moves/DropBlackoutSlam';
import { WrightTripleCut } from './cards/rhythm/montage-rhythm-moves/WrightTripleCut';
import { ComicPanelSplit } from './cards/rhythm/panel-grid-moves/ComicPanelSplit';
import { FlipGridReflow } from './cards/rhythm/panel-grid-moves/FlipGridReflow';
import { GridFlashMosaic } from './cards/rhythm/panel-grid-moves/GridFlashMosaic';
import { QuadSplitParallelScenes } from './cards/rhythm/quad-split-parallel-scenes/QuadSplitParallelScenes';
import { JumpCutPunchIn } from './cards/rhythm/rhythm-interrupt-moves/JumpCutPunchIn';
import { StrobeBlackFrames } from './cards/rhythm/rhythm-interrupt-moves/StrobeBlackFrames';
import { SakugaTimingShift } from './cards/rhythm/sakuga-timing-shift/SakugaTimingShift';
import { SmearMultiples } from './cards/rhythm/smear-multiples/SmearMultiples';
import { SpectrumMorphUi } from './cards/rhythm/spectrum-morph-ui/SpectrumMorphUi';
import { FreezeAnnotateReal } from './cards/rhythm/speed-ramp-freeze/FreezeAnnotateReal';
import { SpeedRampReal } from './cards/rhythm/speed-ramp-freeze/SpeedRampReal';
import { CardFootageCadence } from './cards/rhythm/trailer-grammar-moves/CardFootageCadence';
import { SmashCut } from './cards/rhythm/trailer-grammar-moves/SmashCut';
import { TrailerBumper } from './cards/rhythm/trailer-grammar-moves/TrailerBumper';
import { BottomPushStackWipe } from './cards/transition/bottom-push-stack-wipe/BottomPushStackWipe';
import { BubbleSwarmTakeover } from './cards/transition/bubble-swarm-takeover/BubbleSwarmTakeover';
import { CardFlipReveal } from './cards/transition/card-flip-reveal/CardFlipReveal';
import { CardFlockTumble } from './cards/transition/card-flock-tumble/CardFlockTumble';
import { CircleMatchIris } from './cards/transition/circle-match-iris/CircleMatchIris';
import { ColorBlockStepWipe } from './cards/transition/color-block-step-wipe/ColorBlockStepWipe';
import { CubeNavigation } from './cards/transition/cube-navigation/CubeNavigation';
import { GradientTransition } from './cards/transition/gradient-transition/GradientTransition';
import { LineCarryTransition } from './cards/transition/line-carry-transition/LineCarryTransition';
import { MosaicReframe } from './cards/transition/mosaic-reframe/MosaicReframe';
import { BarnDoorSplit } from './cards/transition/page-turn-transitions/BarnDoorSplit';
import { CubeRotate } from './cards/transition/page-turn-transitions/CubeRotate';
import { PaperPlaneMessenger } from './cards/transition/paper-plane-messenger/PaperPlaneMessenger';
import { InkBleedReveal } from './cards/transition/print-texture-transitions/InkBleedReveal';
import { BlackCardTransition } from './cards/transition/shot-transitions/BlackCardTransition';
import { DarkTunnelTransition } from './cards/transition/shot-transitions/DarkTunnelTransition';
import { FocusHandoffTransition } from './cards/transition/shot-transitions/FocusHandoffTransition';
import { MaskWipeReal } from './cards/transition/shot-transitions/MaskWipeReal';
import { PortalWipeV2 } from './cards/transition/shot-transitions/PortalWipeV2';
import { WhipBrakeReal } from './cards/transition/shot-transitions/WhipBrakeReal';
import { WhipPanReal } from './cards/transition/shot-transitions/WhipPanReal';
import { GlitchDisplace } from './cards/transition/tear-streak-transitions/GlitchDisplace';
import { InvisibleCut } from './cards/transition/transition-hidden-cut/InvisibleCut';
import { LightLeakBurn } from './cards/transition/transition-hidden-cut/LightLeakBurn';
import { VersusSlam } from './cards/transition/transition-hidden-cut/VersusSlam';
import { LetterformZoom } from './cards/transition/transition-travel/LetterformZoom';
import { SharedElementMorph } from './cards/transition/transition-travel/SharedElementMorph';
import { WhiteFlashLogoSimplifyCut } from './cards/transition/white-flash-logo-simplify-cut/WhiteFlashLogoSimplifyCut';
import { BlindsSlice } from './cards/transition/wipe-transitions/BlindsSlice';
import { ClockWipe } from './cards/transition/wipe-transitions/ClockWipe';
import { BlurSlide } from './cards/typography/blur-slide/BlurSlide';
import { BraceExpand } from './cards/typography/brace-expand/BraceExpand';
import { BrandInkOpen } from './cards/typography/brand-ink-open/BrandInkOpen';
import { CelFlashStomp } from './cards/typography/cel-flash-stomp/CelFlashStomp';
import { CountdownArcScatter } from './cards/typography/countdown-arc-scatter/CountdownArcScatter';
import { FlyingWords } from './cards/typography/flying-words/FlyingWords';
import { GlitchCycle } from './cards/typography/glitch-cycle/GlitchCycle';
import { GradientWordSweep } from './cards/typography/gradient-word-sweep/GradientWordSweep';
import { LeadWordZoomAssemble } from './cards/typography/lead-word-zoom-assemble/LeadWordZoomAssemble';
import { MarkerUnderlineTitle } from './cards/typography/marker-underline-title/MarkerUnderlineTitle';
import { OutlineWordFill } from './cards/typography/outline-word-fill/OutlineWordFill';
import { PaperTitleCard } from './cards/typography/paper-title-card/PaperTitleCard';
import { PillChipSlotCycleHandled } from './cards/typography/pill-chip-slot-cycle-handled/PillChipSlotCycleHandled';
import { PillSlotCycle } from './cards/typography/pill-slot-cycle/PillSlotCycle';
import { Scramble } from './cards/typography/scramble/Scramble';
import { SplitFlapFlip } from './cards/typography/split-flap-title/SplitFlapFlip';
import { TextColumnConverge } from './cards/typography/text-column-converge/TextColumnConverge';
import { TitleDemoteToLabel } from './cards/typography/title-demote-to-label/TitleDemoteToLabel';
import { LetterformDriftAssembly } from './cards/typography/type-assembly-moves/LetterformDriftAssembly';
import { SplitTextStagger } from './cards/typography/type-assembly-moves/SplitTextStagger';
import { TextOnPath } from './cards/typography/type-assembly-moves/TextOnPath';
import { TrackingExpandReveal } from './cards/typography/type-assembly-moves/TrackingExpandReveal';
import { LetterDropPhysics } from './cards/typography/type-entrance-moves/LetterDropPhysics';
import { ScrambleDecode } from './cards/typography/type-entrance-moves/ScrambleDecode';
import { FontWeightPump } from './cards/typography/type-rhythm-sync/FontWeightPump';
import { KaraokeFillSync } from './cards/typography/type-rhythm-sync/KaraokeFillSync';
import { TerminalTypewriter } from './cards/typography/typewriter-moves/TerminalTypewriter';
import { TypewriterErrorRetype } from './cards/typography/typewriter-moves/TypewriterErrorRetype';
import { TypingCodeBlock } from './cards/typography/typing-code-block/TypingCodeBlock';
import { VerticalWordRollBlurCycle } from './cards/typography/vertical-word-roll-blur-cycle/VerticalWordRollBlurCycle';
import { WordRelayFilmstrip } from './cards/typography/word-relay-filmstrip/WordRelayFilmstrip';
import { WordRelayGeometry } from './cards/typography/word-relay-geometry/WordRelayGeometry';
import { AvatarBracketCarousel } from './cards/ui-entrance/avatar-bracket-carousel/AvatarBracketCarousel';
import { BezierSourceConvergeMerge } from './cards/ui-entrance/bezier-source-converge-merge/BezierSourceConvergeMerge';
import { CardStack } from './cards/ui-entrance/card-stack/CardStack';
import { Carousel3D } from './cards/ui-entrance/carousel-3d/Carousel3D';
import { ClonerDepthEcho } from './cards/ui-entrance/cloner-depth-echo/ClonerDepthEcho';
import { DeckDealFlyin } from './cards/ui-entrance/deck-deal-flyin/DeckDealFlyin';
import { DocParkLeftPillDeal } from './cards/ui-entrance/doc-park-left-pill-deal/DocParkLeftPillDeal';
import { DocumentTypewriterReveal } from './cards/ui-entrance/document-typewriter-reveal/DocumentTypewriterReveal';
import { DrawSvgTrace } from './cards/ui-entrance/draw-svg-trace/DrawSvgTrace';
import { AxialStretch } from './cards/ui-entrance/element-body-moves/AxialStretch';
import { ContactShadowLift } from './cards/ui-entrance/element-body-moves/ContactShadowLift';
import { FloatingGlossyLabelPills } from './cards/ui-entrance/floating-glossy-label-pills/FloatingGlossyLabelPills';
import { IntegrationHubMap } from './cards/ui-entrance/integration-hub-map/IntegrationHubMap';
import { ListReveal } from './cards/ui-entrance/list-reveal/ListReveal';
import { ListStackPress } from './cards/ui-entrance/list-stack-press/ListStackPress';
import { MorphFromPrimitive } from './cards/ui-entrance/morph-from-primitive/MorphFromPrimitive';
import { NeonFrameForerun } from './cards/ui-entrance/neon-frame-forerun/NeonFrameForerun';
import { NeonFrameForerunOrbit } from './cards/ui-entrance/neon-frame-orbit-drop/NeonFrameForerunOrbit';
import { PageWaterfallWall } from './cards/ui-entrance/page-waterfall-wall/PageWaterfallWall';
import { MaskingTapeSlap } from './cards/ui-entrance/paper-craft-moves/MaskingTapeSlap';
import { PopupBookRise } from './cards/ui-entrance/paper-craft-moves/PopupBookRise';
import { PlatformHingeRise } from './cards/ui-entrance/platform-hinge-rise/PlatformHingeRise';
import { ProductCardProgressiveAssemble } from './cards/ui-entrance/product-card-progressive-assemble/ProductCardProgressiveAssemble';
import { RadialWave } from './cards/ui-entrance/radial-wave/RadialWave';
import { ResearchCardStackScroll } from './cards/ui-entrance/research-card-stack-scroll/ResearchCardStackScroll';
import { RowEmbed } from './cards/ui-entrance/row-embed/RowEmbed';
import { RunwayGroundSkim } from './cards/ui-entrance/runway-ground-skim/RunwayGroundSkim';
import { SkeletonReveal } from './cards/ui-entrance/skeleton-reveal/SkeletonReveal';
import { SvgShapeMorph } from './cards/ui-entrance/svg-shape-morph/SvgShapeMorph';
import { ValueStaggerGradient } from './cards/ui-entrance/value-stagger-gradient/ValueStaggerGradient';
import { BentoLightUp } from './cards/ui-entrance/wall-reveal-moves/BentoLightUp';
import { GridWaveFlip } from './cards/ui-entrance/wall-reveal-moves/GridWaveFlip';
import { WireframeDrawOn } from './cards/ui-entrance/wall-reveal-moves/WireframeDrawOn';
export const CARDS: Record<string, { C: React.FC; d: number; slug: string }> = {
  Basic3DScene: { C: Basic3DScene, d: 180, slug: 'basic-3d-scene' },
  CrashImpactReal: { C: CrashImpactReal, d: 120, slug: 'crash-zoom-punch' },
  CrashZoomReal: { C: CrashZoomReal, d: 120, slug: 'crash-zoom-punch' },
  CursorFlyover: { C: CursorFlyover, d: 180, slug: 'cursor-flyover' },
  DollyZoomReal: { C: DollyZoomReal, d: 135, slug: 'depth-layer-moves' },
  MultiplaneReal: { C: MultiplaneReal, d: 135, slug: 'depth-layer-moves' },
  GrazeFaceTour: { C: GrazeFaceTour, d: 140, slug: 'graze-face-tour' },
  OverheadTabletopDrop: { C: OverheadTabletopDrop, d: 140, slug: 'overhead-camera-moves' },
  TiltReveal: { C: TiltReveal, d: 140, slug: 'overhead-camera-moves' },
  DroneDiveLanding: { C: DroneDiveLanding, d: 140, slug: 'space-camera-moves' },
  ExplodedView: { C: ExplodedView, d: 140, slug: 'space-camera-moves' },
  SteepTiltGlide: { C: SteepTiltGlide, d: 120, slug: 'steep-tilt-glide' },
  BulletTimeFreezeOrbit: { C: BulletTimeFreezeOrbit, d: 140, slug: 'tension-camera-moves' },
  DutchRollToLevel: { C: DutchRollToLevel, d: 140, slug: 'tension-camera-moves' },
  PullBackIsolation: { C: PullBackIsolation, d: 140, slug: 'tension-camera-moves' },
  SlowPushIn: { C: SlowPushIn, d: 140, slug: 'tension-camera-moves' },
  Terminal3D: { C: Terminal3D, d: 180, slug: 'terminal-3d' },
  AvatarGridRadialBuildColorize: { C: AvatarGridRadialBuildColorize, d: 168, slug: 'avatar-grid-radial-build-colorize' },
  BeforeAfterSliderScrub: { C: BeforeAfterSliderScrub, d: 140, slug: 'before-after-slider-scrub' },
  AxisRescaleShockV2: { C: AxisRescaleShockV2, d: 140, slug: 'chart-live-moves' },
  OscilloscopeStreamV2: { C: OscilloscopeStreamV2, d: 112, slug: 'chart-live-moves' },
  UnitDotSwarmRegroupV2: { C: UnitDotSwarmRegroupV2, d: 140, slug: 'chart-live-moves' },
  CounterConfetti: { C: CounterConfetti, d: 138, slug: 'counter-confetti' },
  CycleGlassNodeMorph: { C: CycleGlassNodeMorph, d: 257, slug: 'cycle-glass-node-morph' },
  NeedleSweepSelftest: { C: NeedleSweepSelftest, d: 140, slug: 'gauge-readout-moves' },
  TapeScrollFixedPointer: { C: TapeScrollFixedPointer, d: 140, slug: 'gauge-readout-moves' },
  HatchDepth: { C: HatchDepth, d: 132, slug: 'hatch-depth' },
  OdometerDigitRoll: { C: OdometerDigitRoll, d: 140, slug: 'odometer-digit-roll' },
  ConfettiCrossfire: { C: ConfettiCrossfire, d: 140, slug: 'particle-celebrate-hits' },
  CounterTickSparks: { C: CounterTickSparks, d: 140, slug: 'particle-celebrate-hits' },
  ParticleSandFill: { C: ParticleSandFill, d: 140, slug: 'particle-sand-fill' },
  RingDiagramAnnotationReveal: { C: RingDiagramAnnotationReveal, d: 190, slug: 'ring-diagram-annotation-reveal' },
  BrakeReticleLock: { C: BrakeReticleLock, d: 150, slug: 'scroll-brake-moves' },
  ChangelogScrollBrake: { C: ChangelogScrollBrake, d: 140, slug: 'scroll-brake-moves' },
  TimelineTravel: { C: TimelineTravel, d: 114, slug: 'timeline-travel' },
  AssembleThenTypeFlyin: { C: AssembleThenTypeFlyin, d: 156, slug: 'assemble-then-type-flyin' },
  AuroraBloomBgFlip: { C: AuroraBloomBgFlip, d: 156, slug: 'aurora-bloom-bg-flip' },
  BrandFrameSnap: { C: BrandFrameSnap, d: 130, slug: 'brand-frame-snap' },
  DashboardGlowHighlightPill: { C: DashboardGlowHighlightPill, d: 60, slug: 'dashboard-glow-highlight-pill' },
  LineUnfoldPanel: { C: LineUnfoldPanel, d: 140, slug: 'fui-hud-moves' },
  ReticleLockOn: { C: ReticleLockOn, d: 140, slug: 'fui-hud-moves' },
  FlylineArc: { C: FlylineArc, d: 140, slug: 'glow-flyline-moves' },
  GlowOrbAmbient: { C: GlowOrbAmbient, d: 140, slug: 'glow-flyline-moves' },
  OrbFlylineRelay: { C: OrbFlylineRelay, d: 140, slug: 'glow-flyline-moves' },
  AttentionBounce: { C: AttentionBounce, d: 140, slug: 'icon-performance-moves' },
  PopBurstConfirm: { C: PopBurstConfirm, d: 120, slug: 'icon-performance-moves' },
  AnimeImpact: { C: AnimeImpact, d: 140, slug: 'impact-feedback' },
  HitCounter: { C: HitCounter, d: 140, slug: 'impact-feedback' },
  HalationBloom: { C: HalationBloom, d: 140, slug: 'light-play-moves' },
  SheenSweepRetry: { C: SheenSweepRetry, d: 140, slug: 'light-play-moves' },
  SpotlightSweepReveal: { C: SpotlightSweepReveal, d: 125, slug: 'light-play-moves' },
  LineBoil: { C: LineBoil, d: 105, slug: 'line-boil' },
  RadialRipplePhoneChips: { C: RadialRipplePhoneChips, d: 168, slug: 'radial-ripple-phone-chips' },
  RisoBeatPump: { C: RisoBeatPump, d: 140, slug: 'riso-print-hits' },
  RisoMisregistrationHit: { C: RisoMisregistrationHit, d: 140, slug: 'riso-print-hits' },
  ScanBracketSweep: { C: ScanBracketSweep, d: 150, slug: 'scan-bracket-sweep' },
  ScanlineAnnotateFocus: { C: ScanlineAnnotateFocus, d: 138, slug: 'scanline-annotate-focus' },
  ScanlineAssembleFlyin: { C: ScanlineAssembleFlyin, d: 138, slug: 'scanline-assemble-flyin' },
  ImpactBurstKit: { C: ImpactBurstKit, d: 140, slug: 'slam-entrance-moves' },
  KanadaPerspectiveSnap: { C: KanadaPerspectiveSnap, d: 140, slug: 'slam-entrance-moves' },
  ScoreSlam: { C: ScoreSlam, d: 140, slug: 'slam-entrance-moves' },
  CornerSpotlightReveal: { C: CornerSpotlightReveal, d: 140, slug: 'spotlight-sweep-moves' },
  GlowWakeSleepPanel: { C: GlowWakeSleepPanel, d: 140, slug: 'spotlight-sweep-moves' },
  SlideSpotlightPan: { C: SlideSpotlightPan, d: 140, slug: 'spotlight-sweep-moves' },
  StreamResponse: { C: StreamResponse, d: 150, slug: 'ai-stream-response' },
  AutolayoutGapDial: { C: AutolayoutGapDial, d: 120, slug: 'autolayout-gap-dial' },
  DiagramCascadeBuild: { C: DiagramCascadeBuild, d: 130, slug: 'canvas-materialize-moves' },
  PanelToCanvasMaterialize: { C: PanelToCanvasMaterialize, d: 130, slug: 'canvas-materialize-moves' },
  ChipGridSingleSelectBlackout: { C: ChipGridSingleSelectBlackout, d: 150, slug: 'chip-grid-single-select-blackout' },
  ChipLiftToUserPill: { C: ChipLiftToUserPill, d: 150, slug: 'chip-lift-to-user-pill' },
  CursorCastEnsemble: { C: CursorCastEnsemble, d: 140, slug: 'collab-cursor-moves' },
  CursorDialogueDuet: { C: CursorDialogueDuet, d: 140, slug: 'collab-cursor-moves' },
  CommandPaletteSummon: { C: CommandPaletteSummon, d: 104, slug: 'command-palette-summon' },
  GlassPillDictationTyping: { C: GlassPillDictationTyping, d: 50, slug: 'glass-pill-dictation-typing' },
  HashtagToPillMaterialize: { C: HashtagToPillMaterialize, d: 140, slug: 'hashtag-to-pill-materialize' },
  CursorPerformancePunchIn: { C: CursorPerformancePunchIn, d: 140, slug: 'input-trigger-moves' },
  KeycapSmashCut: { C: KeycapSmashCut, d: 140, slug: 'input-trigger-moves' },
  PickerCarouselFeatureCycle: { C: PickerCarouselFeatureCycle, d: 108, slug: 'picker-carousel-feature-cycle' },
  SegmentedThumbHero: { C: SegmentedThumbHero, d: 110, slug: 'segmented-thumb-hero' },
  PaletteThemeRipple: { C: PaletteThemeRipple, d: 140, slug: 'theme-switch-moves' },
  ThemeSweepToggle: { C: ThemeSweepToggle, d: 140, slug: 'theme-switch-moves' },
  TypeAndFilter: { C: TypeAndFilter, d: 73, slug: 'type-and-filter' },
  VoiceWaveformLive: { C: VoiceWaveformLive, d: 150, slug: 'voice-waveform-live' },
  CraneRiseReveal: { C: CraneRiseReveal, d: 120, slug: 'crane-rise-reveal' },
  DatavizLandscapeOpen: { C: DatavizLandscapeOpen, d: 165, slug: 'dataviz-landscape-open' },
  Fracture: { C: Fracture, d: 156, slug: 'fracture' },
  IconFieldColorize: { C: IconFieldColorize, d: 140, slug: 'icon-field-colorize' },
  LetterspaceMaterialize: { C: LetterspaceMaterialize, d: 140, slug: 'letterspace-materialize' },
  MagicianCardFlourish: { C: MagicianCardFlourish, d: 140, slug: 'magician-card-flourish' },
  OrbitRingTitleOpen: { C: OrbitRingTitleOpen, d: 130, slug: 'orbit-ring-title-open' },
  SpotlightHeroCard: { C: SpotlightHeroCard, d: 139, slug: 'spotlight-hero-card' },
  StrokeSegmentBuild: { C: StrokeSegmentBuild, d: 140, slug: 'stroke-segment-build' },
  TextAsMask: { C: TextAsMask, d: 140, slug: 'text-as-mask' },
  LogoStingButton: { C: LogoStingButton, d: 140, slug: 'edit-hook-moves' },
  GrainDissolve: { C: GrainDissolve, d: 60, slug: 'grain-dissolve' },
  LogoShrinkWordmarkLockup: { C: LogoShrinkWordmarkLockup, d: 132, slug: 'logo-shrink-wordmark-lockup' },
  NeonTripleMarquee: { C: NeonTripleMarquee, d: 150, slug: 'neon-triple-marquee' },
  OutroGroupPhotoLaunch: { C: OutroGroupPhotoLaunch, d: 145, slug: 'outro-group-photo-launch' },
  UiStripAwayOutro: { C: UiStripAwayOutro, d: 130, slug: 'ui-strip-away-outro' },
  IconFlipBloomLogo: { C: IconFlipBloomLogo, d: 130, slug: 'ui-to-brand-morph' },
  InputMorphsIntoLogo: { C: InputMorphsIntoLogo, d: 130, slug: 'ui-to-brand-morph' },
  BeatCutAccelerando: { C: BeatCutAccelerando, d: 140, slug: 'beat-cut-moves' },
  PaparazziFlash: { C: PaparazziFlash, d: 140, slug: 'beat-cut-moves' },
  BeatStepListThemeCycle: { C: BeatStepListThemeCycle, d: 140, slug: 'beat-step-list-theme-cycle' },
  DominoCascade: { C: DominoCascade, d: 140, slug: 'montage-rhythm-moves' },
  DropBlackoutSlam: { C: DropBlackoutSlam, d: 140, slug: 'montage-rhythm-moves' },
  WrightTripleCut: { C: WrightTripleCut, d: 140, slug: 'montage-rhythm-moves' },
  ComicPanelSplit: { C: ComicPanelSplit, d: 140, slug: 'panel-grid-moves' },
  FlipGridReflow: { C: FlipGridReflow, d: 140, slug: 'panel-grid-moves' },
  GridFlashMosaic: { C: GridFlashMosaic, d: 140, slug: 'panel-grid-moves' },
  QuadSplitParallelScenes: { C: QuadSplitParallelScenes, d: 63, slug: 'quad-split-parallel-scenes' },
  JumpCutPunchIn: { C: JumpCutPunchIn, d: 140, slug: 'rhythm-interrupt-moves' },
  StrobeBlackFrames: { C: StrobeBlackFrames, d: 140, slug: 'rhythm-interrupt-moves' },
  SakugaTimingShift: { C: SakugaTimingShift, d: 140, slug: 'sakuga-timing-shift' },
  SmearMultiples: { C: SmearMultiples, d: 140, slug: 'smear-multiples' },
  SpectrumMorphUi: { C: SpectrumMorphUi, d: 140, slug: 'spectrum-morph-ui' },
  FreezeAnnotateReal: { C: FreezeAnnotateReal, d: 135, slug: 'speed-ramp-freeze' },
  SpeedRampReal: { C: SpeedRampReal, d: 135, slug: 'speed-ramp-freeze' },
  CardFootageCadence: { C: CardFootageCadence, d: 140, slug: 'trailer-grammar-moves' },
  SmashCut: { C: SmashCut, d: 140, slug: 'trailer-grammar-moves' },
  TrailerBumper: { C: TrailerBumper, d: 140, slug: 'trailer-grammar-moves' },
  BottomPushStackWipe: { C: BottomPushStackWipe, d: 140, slug: 'bottom-push-stack-wipe' },
  BubbleSwarmTakeover: { C: BubbleSwarmTakeover, d: 130, slug: 'bubble-swarm-takeover' },
  CardFlipReveal: { C: CardFlipReveal, d: 140, slug: 'card-flip-reveal' },
  CardFlockTumble: { C: CardFlockTumble, d: 140, slug: 'card-flock-tumble' },
  CircleMatchIris: { C: CircleMatchIris, d: 140, slug: 'circle-match-iris' },
  ColorBlockStepWipe: { C: ColorBlockStepWipe, d: 140, slug: 'color-block-step-wipe' },
  CubeNavigation: { C: CubeNavigation, d: 180, slug: 'cube-navigation' },
  GradientTransition: { C: GradientTransition, d: 180, slug: 'gradient-transition' },
  LineCarryTransition: { C: LineCarryTransition, d: 140, slug: 'line-carry-transition' },
  MosaicReframe: { C: MosaicReframe, d: 180, slug: 'mosaic-reframe' },
  BarnDoorSplit: { C: BarnDoorSplit, d: 140, slug: 'page-turn-transitions' },
  CubeRotate: { C: CubeRotate, d: 140, slug: 'page-turn-transitions' },
  PaperPlaneMessenger: { C: PaperPlaneMessenger, d: 150, slug: 'paper-plane-messenger' },
  InkBleedReveal: { C: InkBleedReveal, d: 140, slug: 'print-texture-transitions' },
  BlackCardTransition: { C: BlackCardTransition, d: 120, slug: 'shot-transitions' },
  DarkTunnelTransition: { C: DarkTunnelTransition, d: 120, slug: 'shot-transitions' },
  FocusHandoffTransition: { C: FocusHandoffTransition, d: 120, slug: 'shot-transitions' },
  MaskWipeReal: { C: MaskWipeReal, d: 120, slug: 'shot-transitions' },
  PortalWipeV2: { C: PortalWipeV2, d: 140, slug: 'shot-transitions' },
  WhipBrakeReal: { C: WhipBrakeReal, d: 130, slug: 'shot-transitions' },
  WhipPanReal: { C: WhipPanReal, d: 120, slug: 'shot-transitions' },
  GlitchDisplace: { C: GlitchDisplace, d: 140, slug: 'tear-streak-transitions' },
  InvisibleCut: { C: InvisibleCut, d: 140, slug: 'transition-hidden-cut' },
  LightLeakBurn: { C: LightLeakBurn, d: 140, slug: 'transition-hidden-cut' },
  VersusSlam: { C: VersusSlam, d: 140, slug: 'transition-hidden-cut' },
  LetterformZoom: { C: LetterformZoom, d: 140, slug: 'transition-travel' },
  SharedElementMorph: { C: SharedElementMorph, d: 140, slug: 'transition-travel' },
  WhiteFlashLogoSimplifyCut: { C: WhiteFlashLogoSimplifyCut, d: 108, slug: 'white-flash-logo-simplify-cut' },
  BlindsSlice: { C: BlindsSlice, d: 140, slug: 'wipe-transitions' },
  ClockWipe: { C: ClockWipe, d: 140, slug: 'wipe-transitions' },
  BlurSlide: { C: BlurSlide, d: 114, slug: 'blur-slide' },
  BraceExpand: { C: BraceExpand, d: 114, slug: 'brace-expand' },
  BrandInkOpen: { C: BrandInkOpen, d: 104, slug: 'brand-ink-open' },
  CelFlashStomp: { C: CelFlashStomp, d: 140, slug: 'cel-flash-stomp' },
  CountdownArcScatter: { C: CountdownArcScatter, d: 33, slug: 'countdown-arc-scatter' },
  FlyingWords: { C: FlyingWords, d: 180, slug: 'flying-words' },
  GlitchCycle: { C: GlitchCycle, d: 168, slug: 'glitch-cycle' },
  GradientWordSweep: { C: GradientWordSweep, d: 140, slug: 'gradient-word-sweep' },
  LeadWordZoomAssemble: { C: LeadWordZoomAssemble, d: 84, slug: 'lead-word-zoom-assemble' },
  MarkerUnderlineTitle: { C: MarkerUnderlineTitle, d: 140, slug: 'marker-underline-title' },
  OutlineWordFill: { C: OutlineWordFill, d: 75, slug: 'outline-word-fill' },
  PaperTitleCard: { C: PaperTitleCard, d: 55, slug: 'paper-title-card' },
  PillChipSlotCycleHandled: { C: PillChipSlotCycleHandled, d: 150, slug: 'pill-chip-slot-cycle-handled' },
  PillSlotCycle: { C: PillSlotCycle, d: 140, slug: 'pill-slot-cycle' },
  Scramble: { C: Scramble, d: 96, slug: 'scramble' },
  SplitFlapFlip: { C: SplitFlapFlip, d: 140, slug: 'split-flap-title' },
  TextColumnConverge: { C: TextColumnConverge, d: 140, slug: 'text-column-converge' },
  TitleDemoteToLabel: { C: TitleDemoteToLabel, d: 140, slug: 'title-demote-to-label' },
  LetterformDriftAssembly: { C: LetterformDriftAssembly, d: 140, slug: 'type-assembly-moves' },
  SplitTextStagger: { C: SplitTextStagger, d: 140, slug: 'type-assembly-moves' },
  TextOnPath: { C: TextOnPath, d: 140, slug: 'type-assembly-moves' },
  TrackingExpandReveal: { C: TrackingExpandReveal, d: 140, slug: 'type-assembly-moves' },
  LetterDropPhysics: { C: LetterDropPhysics, d: 140, slug: 'type-entrance-moves' },
  ScrambleDecode: { C: ScrambleDecode, d: 140, slug: 'type-entrance-moves' },
  FontWeightPump: { C: FontWeightPump, d: 140, slug: 'type-rhythm-sync' },
  KaraokeFillSync: { C: KaraokeFillSync, d: 140, slug: 'type-rhythm-sync' },
  TerminalTypewriter: { C: TerminalTypewriter, d: 140, slug: 'typewriter-moves' },
  TypewriterErrorRetype: { C: TypewriterErrorRetype, d: 140, slug: 'typewriter-moves' },
  TypingCodeBlock: { C: TypingCodeBlock, d: 138, slug: 'typing-code-block' },
  VerticalWordRollBlurCycle: { C: VerticalWordRollBlurCycle, d: 150, slug: 'vertical-word-roll-blur-cycle' },
  WordRelayFilmstrip: { C: WordRelayFilmstrip, d: 140, slug: 'word-relay-filmstrip' },
  WordRelayGeometry: { C: WordRelayGeometry, d: 180, slug: 'word-relay-geometry' },
  AvatarBracketCarousel: { C: AvatarBracketCarousel, d: 156, slug: 'avatar-bracket-carousel' },
  BezierSourceConvergeMerge: { C: BezierSourceConvergeMerge, d: 168, slug: 'bezier-source-converge-merge' },
  CardStack: { C: CardStack, d: 126, slug: 'card-stack' },
  Carousel3D: { C: Carousel3D, d: 168, slug: 'carousel-3d' },
  ClonerDepthEcho: { C: ClonerDepthEcho, d: 140, slug: 'cloner-depth-echo' },
  DeckDealFlyin: { C: DeckDealFlyin, d: 113, slug: 'deck-deal-flyin' },
  DocParkLeftPillDeal: { C: DocParkLeftPillDeal, d: 174, slug: 'doc-park-left-pill-deal' },
  DocumentTypewriterReveal: { C: DocumentTypewriterReveal, d: 110, slug: 'document-typewriter-reveal' },
  DrawSvgTrace: { C: DrawSvgTrace, d: 140, slug: 'draw-svg-trace' },
  AxialStretch: { C: AxialStretch, d: 140, slug: 'element-body-moves' },
  ContactShadowLift: { C: ContactShadowLift, d: 140, slug: 'element-body-moves' },
  FloatingGlossyLabelPills: { C: FloatingGlossyLabelPills, d: 120, slug: 'floating-glossy-label-pills' },
  IntegrationHubMap: { C: IntegrationHubMap, d: 140, slug: 'integration-hub-map' },
  ListReveal: { C: ListReveal, d: 108, slug: 'list-reveal' },
  ListStackPress: { C: ListStackPress, d: 88, slug: 'list-stack-press' },
  MorphFromPrimitive: { C: MorphFromPrimitive, d: 140, slug: 'morph-from-primitive' },
  NeonFrameForerun: { C: NeonFrameForerun, d: 140, slug: 'neon-frame-forerun' },
  NeonFrameForerunOrbit: { C: NeonFrameForerunOrbit, d: 140, slug: 'neon-frame-orbit-drop' },
  PageWaterfallWall: { C: PageWaterfallWall, d: 140, slug: 'page-waterfall-wall' },
  MaskingTapeSlap: { C: MaskingTapeSlap, d: 140, slug: 'paper-craft-moves' },
  PopupBookRise: { C: PopupBookRise, d: 140, slug: 'paper-craft-moves' },
  PlatformHingeRise: { C: PlatformHingeRise, d: 104, slug: 'platform-hinge-rise' },
  ProductCardProgressiveAssemble: { C: ProductCardProgressiveAssemble, d: 150, slug: 'product-card-progressive-assemble' },
  RadialWave: { C: RadialWave, d: 114, slug: 'radial-wave' },
  ResearchCardStackScroll: { C: ResearchCardStackScroll, d: 144, slug: 'research-card-stack-scroll' },
  RowEmbed: { C: RowEmbed, d: 68, slug: 'row-embed' },
  RunwayGroundSkim: { C: RunwayGroundSkim, d: 140, slug: 'runway-ground-skim' },
  SkeletonReveal: { C: SkeletonReveal, d: 172, slug: 'skeleton-reveal' },
  SvgShapeMorph: { C: SvgShapeMorph, d: 156, slug: 'svg-shape-morph' },
  ValueStaggerGradient: { C: ValueStaggerGradient, d: 150, slug: 'value-stagger-gradient' },
  BentoLightUp: { C: BentoLightUp, d: 150, slug: 'wall-reveal-moves' },
  GridWaveFlip: { C: GridWaveFlip, d: 150, slug: 'wall-reveal-moves' },
  WireframeDrawOn: { C: WireframeDrawOn, d: 150, slug: 'wall-reveal-moves' },
};
