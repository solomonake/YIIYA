import sys,glob; from PIL import Image
p=sys.argv[1]; f=[f'{p}_v{i*45:03d}.png' for i in range(8)]+[p+'_face.png',p+'_hand.png']; im=[Image.open(x).convert('RGB') for x in f]; w=im[0].width
s=Image.new('RGB',(w*5,w*2)); [s.paste(x,(i%5*w,i//5*w)) for i,x in enumerate(im)]; s.save(p+'_sheet.png')
