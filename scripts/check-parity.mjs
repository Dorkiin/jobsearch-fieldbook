// Run after fetching origin/main. Only the staging overlay may diverge.
import {execFileSync} from 'node:child_process';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const target='origin/main';
git('merge-base','--is-ancestor',target,'HEAD');
const allowed=new Set(['src/web/stage.css','src/web/stage.mjs','src/web/stage.html',
  'src/web/achievement-editor.mjs','src/web/actions.mjs','src/web/import-dialog.mjs','src/web/workspace.mjs','src/domain/import-cv.mjs']);
const changed=git('diff','--name-only',target,'HEAD','--','src/web','src/domain')
  .split('\n').filter(file=>file && !allowed.has(file));
if(changed.length) throw Error('Review staging divergence: '+changed.join(', '));
console.log('Production base included',git('rev-parse','--short',target));