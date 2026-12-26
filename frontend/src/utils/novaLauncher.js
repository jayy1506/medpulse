export const openNovaModelAnswer = ({
  questionId,
  srNo,
  question,
  subject,
  unit,
  marks = 5
}) => {
  window.dispatchEvent(
    new CustomEvent('nova_open_model_answer', {
      detail: {
        questionId,
        srNo,
        question,
        subject,
        unit,
        marks
      }
    })
  );
};
