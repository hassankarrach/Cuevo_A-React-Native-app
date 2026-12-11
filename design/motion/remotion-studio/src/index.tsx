import {registerRoot, Composition, Sequence} from 'remotion';
import {Opening} from './Opening';
import {ReferenceOpening} from './ReferenceOpening';
import {GetStarted} from './GetStarted';
import {SignUp, signUpDuration} from './SignUp';
import {ProductText, productTextDuration} from './ProductText';
import {HomeDemo} from './HomeDemo';
import './style.css';

const Root = () => <>
 <Composition id="Reference-Phone-Opening" component={ReferenceOpening} width={1920} height={1080} fps={60} durationInFrames={180} />
 <Composition id="Cuevo-Opening" component={Opening} width={1920} height={1080} fps={60} durationInFrames={180} />
 <Composition id="Cuevo-Get-Started" component={GetStarted} width={1920} height={1080} fps={60} durationInFrames={511} />
 <Composition id="Cuevo-Sign-Up" component={SignUp} width={1920} height={1080} fps={60} durationInFrames={signUpDuration} />
 <Composition id="Cuevo-Product-Text" component={ProductText} width={1920} height={1080} fps={60} durationInFrames={productTextDuration} />
 <Composition id="Cuevo-Home-Demo" component={HomeDemo} width={1920} height={1080} fps={60} durationInFrames={270} />
 <Composition id="Cuevo-Opening-Home" component={() => <><Sequence from={0} durationInFrames={180}><ReferenceOpening/></Sequence><Sequence from={180} durationInFrames={270}><HomeDemo/></Sequence></>} width={1920} height={1080} fps={60} durationInFrames={450} />
</>;
registerRoot(Root);
