# Pix dentro da loja

## Por quê
Hoje o Pix é pago numa tela do Mercado Pago que não mostra a aprovação para a cliente. A loja não controla essa tela.

## Objetivo
A cliente paga o Pix na própria loja e vê "Pagamento aprovado" sem sair nem recarregar.

Fora do escopo: cartão dentro da loja, boleto, e-mail de aviso, mudança de preço ou de prazo de reserva.

## Caminhos considerados
1. **Pix dentro da loja (escolhido).** Controle total da tela e sem a opção "conta Mercado Pago" no Pix. Mais código.
2. Mercado Pago em outra aba. Menos código, mas confuso no celular e sujeito a bloqueio de pop-up.

## Como funciona
- **Finalização:** o botão único "Ir para o pagamento" vira dois, "Pagar com Pix" e "Pagar com cartão".
- **Pix:** a cliente vai para `/pedido/<número>`, que mostra o QR Code, o botão "Copiar código Pix" e "Aguardando pagamento".
- **Aprovação:** a página consulta o pedido a cada poucos segundos, durante toda a reserva (hoje desiste em 3 minutos), e troca sozinha para "Pagamento aprovado!".
- **Cartão:** continua no Mercado Pago como hoje, sem Pix na lista.
- **Quem muda de ideia:** a página do pedido oferece "Pagar com cartão". Ao escolher, o Pix pendente é cancelado, para não haver pagamento em dobro.
- **Servidor:** nova rota que cria o Pix pela API de pagamentos do Mercado Pago. O valor vem do banco. Pedir de novo devolve o mesmo Pix, sem criar outro. O Pix vence junto com a reserva (2 horas).
- **Confirmação:** o aviso (webhook) atual já marca o pedido como pago. Não há mudança no banco.
- **Reembolso:** pedido reembolsado passa a mostrar "Pagamento devolvido" (hoje mostra "Pagamento confirmado!").

## Riscos e verificação
- A criação de Pix pela API ainda não foi testada com este token. É a primeira coisa a verificar; se o Mercado Pago recusar, parar e reavaliar.
- Testes automáticos para a rota e para os estados da página do pedido.
- No fim, um pagamento Pix real de baixo valor, feito e devolvido pela dona da conta.
