import React from 'react';
export default function SafeImage(props: { src: string; alt: string }) { return <img src={props.src} alt={props.alt} />; }
