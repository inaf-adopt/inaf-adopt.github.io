// Show the laboratory video only when the MP4 is available on GitHub Pages.
(async function () {
  const section = document.getElementById('nirvana-aiv-video');
  const video = section?.querySelector('video[data-video-src]');
  if (!video) return;
  try {
    const response = await fetch(video.dataset.videoSrc, {method:'HEAD',cache:'no-cache'});
    if (!response.ok || !(response.headers.get('content-type') || '').toLowerCase().startsWith('video/mp4')) return;
    video.src = video.dataset.videoSrc;
    section.hidden = false;
    section.style.removeProperty('display');
  } catch { /* Leave the section hidden until the video is available. */ }
})();
