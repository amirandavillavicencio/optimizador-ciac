import {solveAlternatives} from './engine.js';
self.onmessage = ({data}) => {
  try {
    const {model, config, tutors, mode, locked, excluded} = data;
    self.postMessage({proposals: solveAlternatives(
      model, config, tutors, mode, locked, excluded)});
  } catch (error) {
    self.postMessage({error: error.message});
  }
};
