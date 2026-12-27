export const controlSizeProp = {
  type:String,
  validator:value=>['small','middle','large'].includes(value)
}
