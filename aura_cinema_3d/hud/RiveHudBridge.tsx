import React, {Component, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {RemotionRiveCanvas, type RiveCanvasRef} from '@remotion/rive';
import type {File as RiveFile, StateMachineInstance} from '@rive-app/canvas-advanced';
import {useVideoConfig} from 'remotion';

export interface RiveHudBridgeProps {
  rivSrc?: string;
  artboard?: string;
  stateMachineName?: string;
  numericInputs?: Record<string, number>;
  booleanInputs?: Record<string, boolean>;
  frame: number;
  fallbackRender: () => React.ReactNode;
  style?: React.CSSProperties;
}

interface ErrorBoundaryProps {
  rivSrc: string;
  fallbackRender: () => React.ReactNode;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class RiveErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
  };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return {hasError: true};
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.rivSrc !== this.props.rivSrc) {
      this.setState({hasError: false});
    }
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return this.props.fallbackRender();
    }
    return this.props.children;
  }
}

interface ActiveRiveLayerProps {
  rivSrc: string;
  artboard?: string;
  stateMachineName?: string;
  numericInputs?: Record<string, number>;
  booleanInputs?: Record<string, boolean>;
  frame: number;
  fallbackRender: () => React.ReactNode;
}

const ActiveRiveLayer: React.FC<ActiveRiveLayerProps> = ({
  rivSrc,
  artboard,
  stateMachineName,
  numericInputs,
  booleanInputs,
  frame,
  fallbackRender,
}) => {
  const {fps, width, height} = useVideoConfig();
  const riveRef = useRef<RiveCanvasRef>(null);
  const stateMachineRef = useRef<StateMachineInstance | null>(null);
  const lastFrameRef = useRef<number>(frame);
  const [loadedVersion, setLoadedVersion] = useState(0);

  const handleLoad = useCallback((_file: RiveFile) => {
    setLoadedVersion((v) => v + 1);
  }, []);

  // Tear down any active StateMachineInstance when asset, artboard, or state machine changes
  useEffect(() => {
    return () => {
      if (stateMachineRef.current) {
        stateMachineRef.current.delete();
        stateMachineRef.current = null;
      }
    };
  }, [rivSrc, artboard, stateMachineName]);

  // Synchronize deterministic Remotion frame and state-machine inputs with Rive WASM
  useEffect(() => {
    if (!stateMachineName || loadedVersion === 0) {
      return;
    }
    const handle = riveRef.current;
    const canvasApi = handle?.getCanvas();
    const activeArtboard = handle?.getArtboard();
    const renderer = handle?.getRenderer();
    if (!canvasApi || !activeArtboard || !renderer) {
      return;
    }

    canvasApi.requestAnimationFrame(() => {
      try {
        if (!stateMachineRef.current) {
          const smDef = activeArtboard.stateMachineByName(stateMachineName);
          stateMachineRef.current = new canvasApi.StateMachineInstance(smDef, activeArtboard);
          lastFrameRef.current = frame;
        }

        const sm = stateMachineRef.current;
        const inputCount = sm.inputCount();
        for (let i = 0; i < inputCount; i++) {
          const input = sm.input(i);
          const name = input.name;
          if (numericInputs && name in numericInputs && input.type === canvasApi.SMIInput.number) {
            input.asNumber().value = numericInputs[name];
          } else if (booleanInputs && name in booleanInputs && input.type === canvasApi.SMIInput.bool) {
            input.asBool().value = booleanInputs[name];
          }
        }

        const safeFps = Math.max(1, fps);
        const deltaSec = Math.max(0, (frame - lastFrameRef.current) / safeFps);
        sm.advance(deltaSec);
        activeArtboard.advance(deltaSec);
        lastFrameRef.current = frame;

        renderer.clear();
        renderer.save();
        renderer.align(
          canvasApi.Fit.contain,
          canvasApi.Alignment.center,
          {
            minX: 0,
            minY: 0,
            maxX: width,
            maxY: height,
          },
          activeArtboard.bounds,
        );
        activeArtboard.draw(renderer);
        renderer.restore();
      } catch {
        // If named state machine is absent in the .riv file, RemotionRiveCanvas linear playback remains active
      }
    });
  }, [loadedVersion, stateMachineName, numericInputs, booleanInputs, frame, fps, width, height]);

  return (
    <RiveErrorBoundary rivSrc={rivSrc} fallbackRender={fallbackRender}>
      <RemotionRiveCanvas
        ref={riveRef}
        src={rivSrc}
        artboard={artboard}
        fit="contain"
        alignment="center"
        onLoad={handleLoad}
      />
    </RiveErrorBoundary>
  );
};

/**
 * Deterministic HUD bridge connecting Remotion timelines to optional @remotion/rive
 * `.riv` assets, seamlessly rendering crisp 4K-vector SVG fallbacks when `rivSrc` is absent.
 */
export const RiveHudBridge: React.FC<RiveHudBridgeProps> = ({
  rivSrc,
  artboard,
  stateMachineName,
  numericInputs,
  booleanInputs,
  frame,
  fallbackRender,
  style,
}) => {
  const hasRivSource = typeof rivSrc === 'string' && rivSrc.trim().length > 0;

  const containerStyle = useMemo<React.CSSProperties>(
    () => ({
      pointerEvents: 'none',
      ...style,
    }),
    [style],
  );

  if (!hasRivSource || !rivSrc) {
    return (
      <div style={containerStyle} data-rive-bridge="svg-fallback" data-frame={frame}>
        {fallbackRender()}
      </div>
    );
  }

  return (
    <div style={containerStyle} data-rive-bridge="rive-canvas" data-frame={frame}>
      <ActiveRiveLayer
        rivSrc={rivSrc}
        artboard={artboard}
        stateMachineName={stateMachineName}
        numericInputs={numericInputs}
        booleanInputs={booleanInputs}
        frame={frame}
        fallbackRender={fallbackRender}
      />
    </div>
  );
};
