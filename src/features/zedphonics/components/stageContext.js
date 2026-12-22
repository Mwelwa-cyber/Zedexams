import { createContext, useContext } from 'react'
import { fitStage } from '../lib/stageFitCore'

/** The fit of the screen being drawn, for parts that size or read touches. */
export const StageContext = createContext(fitStage(800, 360))
export const useStage = () => useContext(StageContext)
