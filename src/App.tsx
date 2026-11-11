import { useState } from 'react';
import { TabellaPartite } from './components/TabellePartite';
import { LogoIntro } from './components/LogoIntro';

function App() {
  const [isLoading, setIsLoading] = useState(true);

  return (
    <>
      <LogoIntro isLoading={isLoading} />
      <TabellaPartite onAuthLoadingChange={setIsLoading} />
    </>
  );
}

export default App;