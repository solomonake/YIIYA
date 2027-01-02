import sys; from PIL import Image
p=sys.argv[1]; N=[f'w{i}' for i in range(6)]+['f0','f1','f2','i0','h0','h1']; I=[Image.open(f'{p}_{n}.png').convert('RGB') for n in N]; w=I[0].width; s=Image.new('RGB',(w*6,w*2)); [s.paste(x,(i%6*w,i//6*w)) for i,x in enumerate(I)]; s.save(p+'_strip.png')
