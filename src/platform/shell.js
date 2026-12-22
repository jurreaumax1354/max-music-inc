export function shell(read) {
  return read('index.html').replace('</head>',`<link rel="stylesheet" href="/enterprise/studio.css">
<script type="module" src="/enterprise/app.js"></script></head>`)
          .replace('</main>',()=>'</main>'+read('../institution/index.html'));
}
