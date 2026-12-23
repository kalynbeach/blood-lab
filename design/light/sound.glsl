float a_row(int r,float f){
  float x=clamp(f,0.,1.)*15.;int i=int(min(floor(x),14.));int j=i+1;
  return mix(PAST[r*4+(i>>2)][i&3],PAST[r*4+(j>>2)][j&3],x-float(i));
}
float a_now(float f){return a_row(0,f);}
float a_past(float f,float age){
  float x=clamp(age,0.,1.)*30.;if(x<STEP)return mix(a_row(0,f),a_row(1,f),x/STEP);
  float k=min(x-STEP,30.);int r=int(min(floor(k),29.));return mix(a_row(r+1,f),a_row(r+2,f),k-float(r));
}
