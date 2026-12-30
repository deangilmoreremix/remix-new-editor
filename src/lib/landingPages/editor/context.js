import { createContext, useContext } from 'react';

/** What every editor component needs from the page it is on: the page row, contact tokens, event handlers. */
export const PageContext = createContext({ page: null, tokens: {}, handlers: {}, preview: true, getStyle: () => null, getTray: () => [] });
export const usePage = () => useContext(PageContext);

/** The message shown after a visitor signs up with an email box (edited on the page settings, "Thank-you message"). */
export const ThanksContext = createContext('Thanks! Check your inbox.');
export const useThanks = () => useContext(ThanksContext);

/** Page-level "After the form is sent" settings (root props of the page): { afterSubmitAction, afterSubmitUrl, afterSubmitButtonText }. */
export const AfterSubmitContext = createContext({});
export const useAfterSubmit = () => useContext(AfterSubmitContext);

/** Viewer options (type, alt text, shape, controls, autoplay, loop, caption) from the component that holds the video slot. */
export const ViewerContext = createContext({});
export const useViewer = () => useContext(ViewerContext);

/** The page's interactive-video cues (already sanitised by sanitizeInteractive), or null. Provided by the page root; read by the video slot. */
export const InteractiveContext = createContext(null);
export const useInteractive = () => useContext(InteractiveContext);

/** The business pictures the owner approved with a rights decision (see enhance/profileImages.js): offered at the top of every picture field's library. */
export const ProfileImagesContext = createContext([]);
export const useProfileImages = () => useContext(ProfileImagesContext);

/** The business videos the owner approved with a rights decision (see enhance/profileVideos.js): offered in the video fields' library. */
export const ProfileVideosContext = createContext([]);
export const useProfileVideos = () => useContext(ProfileVideosContext);
