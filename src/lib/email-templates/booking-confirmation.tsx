import { Body, Container, Head, Heading, Hr, Html, Link, Preview, Section, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'

export interface BookingConfirmationProps {
  firstName?: string
  dayLabel?: string
  startLabel?: string
  endLabel?: string
  appliance?: string
  bring?: string
  postcode?: string
  statusUrl?: string
}

const row = { color: '#2a1d18', fontSize: '15px', lineHeight: '22px', margin: '0 0 6px' }
const label = { color: '#8a7d74' }

function BookingConfirmation({
  firstName = 'there',
  dayLabel = '',
  startLabel = '',
  endLabel = '',
  appliance = 'appliance',
  bring = 'his diagnostic kit',
  postcode = '',
  statusUrl = '',
}: BookingConfirmationProps) {
  return (
    <Html lang="en-GB">
      <Head />
      <Preview>You're booked with Halloran, {dayLabel} {startLabel} (UK time)</Preview>
      <Body style={{ backgroundColor: '#ffffff', margin: 0, padding: '24px 0', fontFamily: 'Arial, sans-serif' }}>
        <Container style={{ backgroundColor: '#ffffff', border: '1px solid #e8e4d8', borderRadius: '16px', margin: '0 auto', maxWidth: '520px', padding: '32px 28px' }}>
          <Text style={{ color: '#bc2823', fontSize: '13px', fontWeight: 700, letterSpacing: '0.08em', margin: '0 0 4px', textTransform: 'uppercase' }}>
            Halloran Appliance Repair
          </Text>
          <Heading as="h1" style={{ color: '#2a1d18', fontSize: '24px', fontWeight: 600, lineHeight: '30px', margin: '0 0 16px' }}>
            You're booked, {firstName}
          </Heading>
          <Section style={{ backgroundColor: '#faf9f1', borderRadius: '12px', margin: '0 0 16px', padding: '16px 20px' }}>
            <Text style={row}><span style={label}>Day: </span>{dayLabel}</Text>
            <Text style={row}><span style={label}>Time: </span>{startLabel} to {endLabel} (UK time)</Text>
            <Text style={row}><span style={label}>Appliance: </span>{appliance}</Text>
            <Text style={row}><span style={label}>Sam will bring: </span>{bring}</Text>
            {postcode ? <Text style={{ ...row, margin: 0 }}><span style={label}>Postcode: </span>{postcode}</Text> : null}
          </Section>
          <Text style={{ color: '#2a1d18', fontSize: '15px', fontWeight: 700, lineHeight: '22px', margin: '0 0 4px' }}>What happens next</Text>
          <Text style={{ color: '#2a1d18', fontSize: '15px', lineHeight: '22px', margin: '0 0 16px' }}>
            Sam will message you on WhatsApp if anything changes. You'll get a reminder the evening before.
          </Text>
          {statusUrl ? (
            <Text style={{ fontSize: '14px', lineHeight: '20px', margin: '0 0 8px' }}>
              <Link href={statusUrl} style={{ color: '#bc2823', fontWeight: 600 }}>Check your booking status</Link>
            </Text>
          ) : null}
          <Hr style={{ borderColor: '#e8e4d8', margin: '20px 0' }} />
          <Text style={{ color: '#8a7d74', fontSize: '12px', lineHeight: '18px', margin: 0 }}>
            Halloran Appliance Repair, Stockport. You are getting this because you booked a repair with Sam.
          </Text>
        </Container>
      </Body>
    </Html>
  )
}

export const template = {
  component: BookingConfirmation,
  subject: (data: Record<string, any>) =>
    `You're booked with Halloran, ${data['dayLabel'] ?? ''} ${data['startLabel'] ?? ''} (UK time)`,
  displayName: 'Booking confirmation (on approval)',
  previewData: {
    firstName: 'Alex',
    dayLabel: 'Fri 2 Oct',
    startLabel: '08:15',
    endLabel: '09:00',
    appliance: 'washing machine',
    bring: 'a drain pump',
    postcode: 'SK4 2AA',
    statusUrl: 'https://example.com/r/abc123',
  },
} satisfies TemplateEntry
