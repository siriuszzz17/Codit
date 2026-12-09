"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  type IframeHTMLAttributes,
} from "react";
import {
  loadSandboxDocument,
  resolveSandboxOrigin,
} from "@/modules/sandbox/sandbox-origin";

export interface SandboxFrameProps
  extends Omit<IframeHTMLAttributes<HTMLIFrameElement>, "src" | "srcDoc" | "sandbox"> {
  /** Documento completo a renderizar no sandbox isolado. */
  html: string;
}

/**
 * `<iframe sandbox="allow-scripts">` que usa a origem separada do sandbox
 * quando configurada (SEC-02) e `srcdoc` no modo atual.
 */
export const SandboxFrame = forwardRef<HTMLIFrameElement, SandboxFrameProps>(
  function SandboxFrame({ html, title, ...rest }, forwardedRef) {
    const innerRef = useRef<HTMLIFrameElement | null>(null);
    useImperativeHandle(forwardedRef, () => innerRef.current as HTMLIFrameElement);
    const origin = resolveSandboxOrigin();

    useEffect(() => {
      if (!origin || !innerRef.current) return undefined;
      return loadSandboxDocument(innerRef.current, html, origin);
    }, [html, origin]);

    return (
      <iframe
        ref={innerRef}
        title={title}
        sandbox="allow-scripts"
        {...(origin ? {} : { srcDoc: html })}
        {...rest}
      />
    );
  },
);
