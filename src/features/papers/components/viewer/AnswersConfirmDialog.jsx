/**
 * The "are you sure" step before the answer sheet is revealed.
 */
import BottomSheet from '../../../../shared/components/BottomSheet'

function AnswersConfirmDialog({ onCancel, onConfirm }) {
  return (
    <BottomSheet open look="learner" title="Show the answers?" onClose={onCancel}>
      <p className="zs-paper-ask">
        You learn the most when you try the questions yourself first. Do you want to see the answers now?
      </p>
      <div className="lhx-popup-actions">
        <button type="button" onClick={onConfirm} className="lhx-btn lhx-btn-primary lhx-btn-block">
          Yes, show answers
        </button>
        <button type="button" onClick={onCancel} className="lhx-btn lhx-btn-second lhx-btn-block">
          Keep trying first
        </button>
      </div>
    </BottomSheet>
  )
}

export default AnswersConfirmDialog
