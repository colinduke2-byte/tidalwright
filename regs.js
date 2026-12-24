// Numbers handed from one function to the next without garbage. When the browser does not fold a call into its caller, every number with a
// fraction that goes in or comes back out is put in a small object of its own: a height of the ground was 12 to 60 of them, and a few
// hundred heights are asked for each frame. So the big functions behind the ground, the noise and the waves take their numbers from this one
// array and leave the answer in NUM[0]; a wrapper of one line, small enough always to be folded in, keeps the old call:
//   const N = (x, y) => { NUM[0] = x; NUM[1] = y; noise(); return NUM[0]; }
// The rules: such a function reads all it was given into names of its own before it does anything else, and writes NUM[0] last; and the caller
// calls nothing else between filling the array and the call, nor between the call and reading the answer.
export const NUM = new Float64Array(16);
